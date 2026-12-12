"""Memory store: one JSON file per device until the database lands (TRD D5).

Every read and write is scoped by (device, character): there is no query that
crosses characters (TR-30). Writes are serialised with a lock and replace the
file atomically, so a crash mid-write never leaves half a file.
"""

from __future__ import annotations

import json
import math
import os
import re
import tempfile
import threading
import time
import uuid
from pathlib import Path
from typing import Callable, Dict, List, Optional, Sequence

from .models import (
    CATEGORIES,
    DEFAULT_IMPORTANCE,
    MAX_PER_CHARACTER,
    SENSITIVE_CATEGORIES,
    Candidate,
    Memory,
    clean_text,
)
from .sensitive import sensitive_category

DEVICE_ID = re.compile(r"^[A-Za-z0-9_-]{8,64}$")


def _key(text: str) -> str:
    return re.sub(r"[^a-z0-9 ]", "", text.lower()).strip()


def retention_score(m: Memory, now: float) -> float:
    """Importance, fading with a 30-day half-life. Used for ranking and eviction."""
    age_days = max(0.0, now - m.updated_at) / 86_400
    return m.importance * math.pow(0.5, age_days / 30)


class MemoryStore:
    def __init__(self, directory: str, clock: Callable[[], float] = time.time) -> None:
        self._dir = Path(directory)
        self._clock = clock
        self._lock = threading.RLock()

    # -- file access -------------------------------------------------------

    def _path(self, device: str) -> Path:
        if not DEVICE_ID.match(device):  # the id becomes a file name
            raise ValueError("invalid device id")
        return self._dir / f"{device}.json"

    def _load(self, device: str) -> dict:
        path = self._path(device)
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
        except (FileNotFoundError, ValueError):
            data = {}
        data.setdefault("memories", [])
        data.setdefault("disabled", [])
        data.setdefault("last_seen", {})
        data.setdefault("summary", {})
        return data

    def _save(self, device: str, data: dict) -> None:
        path = self._path(device)
        self._dir.mkdir(parents=True, exist_ok=True)
        fd, tmp = tempfile.mkstemp(dir=str(self._dir), suffix=".tmp")
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False)
        os.replace(tmp, path)

    def _memories(self, data: dict, character: str) -> List[Memory]:
        return [Memory(**m) for m in data["memories"] if m["character_id"] == character]

    # -- reads -------------------------------------------------------------

    def list(self, device: str, character: str) -> List[Memory]:
        with self._lock:
            items = self._memories(self._load(device), character)
        return sorted(items, key=lambda m: m.updated_at, reverse=True)

    def enabled(self, device: str, character: str) -> bool:
        with self._lock:
            return character not in self._load(device)["disabled"]

    def summary(self, device: str, character: str) -> Optional[str]:
        with self._lock:
            return self._load(device)["summary"].get(character)

    # -- writes ------------------------------------------------------------

    def set_enabled(self, device: str, character: str, enabled: bool) -> None:
        with self._lock:
            data = self._load(device)
            disabled = set(data["disabled"])
            (disabled.discard if enabled else disabled.add)(character)
            data["disabled"] = sorted(disabled)
            self._save(device, data)

    def touch(self, device: str, character: str) -> Optional[float]:
        """Record a chat now; return when the previous one was (for continuity)."""
        with self._lock:
            data = self._load(device)
            previous = data["last_seen"].get(character)
            data["last_seen"][character] = self._clock()
            self._save(device, data)
            return previous

    def add(self, device: str, character: str, text: str, category: str = "other",
            importance: int = DEFAULT_IMPORTANCE) -> Optional[Memory]:
        """A memory the user typed. Sensitive categories are allowed here (FR-6.4)."""
        text = clean_text(text)
        if not text or category not in CATEGORIES + SENSITIVE_CATEGORIES:
            return None
        with self._lock:
            data = self._load(device)
            memory = self._new(character, category, text, importance, "user")
            data["memories"].append(memory.model_dump())
            self._evict(data, character)
            self._save(device, data)
            return memory

    def update(self, device: str, memory_id: str, text: str) -> Optional[Memory]:
        text = clean_text(text)
        if not text:
            return None
        with self._lock:
            data = self._load(device)
            for raw in data["memories"]:
                if raw["id"] == memory_id:
                    # An edit makes it the user's own words: extraction won't overwrite it.
                    raw.update(text=text, source="user", updated_at=self._clock())
                    self._save(device, data)
                    return Memory(**raw)
        return None

    def delete(self, device: str, memory_id: str) -> bool:
        with self._lock:
            data = self._load(device)
            kept = [m for m in data["memories"] if m["id"] != memory_id]
            if len(kept) == len(data["memories"]):
                return False
            data["memories"] = kept
            self._save(device, data)
            return True

    def clear(self, device: str, character: str) -> int:
        with self._lock:
            data = self._load(device)
            before = len(data["memories"])
            data["memories"] = [m for m in data["memories"] if m["character_id"] != character]
            data["summary"].pop(character, None)
            self._save(device, data)
            return before - len(data["memories"])

    def apply(self, device: str, character: str, candidates: Sequence[Candidate],
              summary: Optional[str] = None) -> int:
        """Merge extracted facts. Returns how many were added or changed."""
        changed = 0
        with self._lock:
            data = self._load(device)
            if character in data["disabled"]:
                return 0
            mine = [m for m in data["memories"] if m["character_id"] == character]
            by_id: Dict[str, dict] = {m["id"]: m for m in mine}
            seen = {_key(m["text"]) for m in mine}
            for c in candidates:
                text = clean_text(c.text)
                if not text or c.category not in CATEGORIES or sensitive_category(text):
                    continue  # sensitive or malformed: never stored automatically (FR-6.4)
                importance = min(5, max(1, int(c.importance)))
                target = by_id.get(c.supersedes or "")
                if target is not None:
                    if target["source"] == "user":
                        continue  # never overwrite the user's own words
                    target.update(text=text, importance=importance, updated_at=self._clock())
                    seen.add(_key(text))
                    changed += 1
                    continue
                if _key(text) in seen:
                    continue
                memory = self._new(character, c.category, text, importance, "auto").model_dump()
                data["memories"].append(memory)
                by_id[memory["id"]] = memory
                seen.add(_key(text))
                changed += 1
            if summary:
                data["summary"][character] = clean_text(summary)
            self._evict(data, character)
            self._save(device, data)
        return changed

    def _new(self, character: str, category: str, text: str, importance: int, source: str) -> Memory:
        now = self._clock()
        return Memory(id=uuid.uuid4().hex, character_id=character, category=category, text=text,
                      importance=importance, source=source, created_at=now, updated_at=now)

    def _evict(self, data: dict, character: str) -> None:
        """Keep at most MAX_PER_CHARACTER: drop the weakest automatic memories first."""
        mine = self._memories(data, character)
        excess = len(mine) - MAX_PER_CHARACTER
        if excess <= 0:
            return
        now = self._clock()
        auto = sorted((m for m in mine if m.source == "auto"), key=lambda m: retention_score(m, now))
        drop = {m.id for m in auto[:excess]}
        data["memories"] = [m for m in data["memories"] if m["id"] not in drop]
