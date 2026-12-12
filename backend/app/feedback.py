"""Ratings and reports (PRD FR-1.4, FR-4.4).

Stored as JSON lines until the database lands (TRD D1). Each record carries
only what review needs: a report keeps the reported reply plus a short excerpt
before it; a rating keeps no message text at all.
"""

from __future__ import annotations

import asyncio
import json
import threading
import time
import uuid
from pathlib import Path
from typing import List, Optional

from pydantic import BaseModel, Field
from typing_extensions import Literal

from .chat.protocol import WireTurn

_ID = Field(min_length=1, max_length=64, pattern=r"^[A-Za-z0-9_-]+$")


class Rating(BaseModel):
    message_id: str = _ID
    character_id: str = _ID
    value: Literal[1, -1]
    reasons: List[Literal["out_of_character", "too_long", "didnt_understand", "inappropriate", "other"]] = Field(
        default_factory=list, max_length=5
    )


class Report(BaseModel):
    message_id: str = _ID
    character_id: str = _ID
    reason: Literal["harmful", "sexual", "hateful", "wrong", "other"]
    note: Optional[str] = Field(default=None, max_length=500)
    # The reported reply last, with up to four messages before it.
    excerpt: List[WireTurn] = Field(min_length=1, max_length=5)


class FeedbackStore:
    def __init__(self, directory: str) -> None:
        self._dir = Path(directory)
        self._lock = threading.Lock()  # writes happen on worker threads

    async def append(self, kind: Literal["ratings", "reports"], record: BaseModel) -> str:
        record_id = uuid.uuid4().hex
        line = json.dumps({"id": record_id, "at": int(time.time()), **record.model_dump()}, ensure_ascii=False)
        await asyncio.to_thread(self._write, kind, line)
        return record_id

    def _write(self, kind: str, line: str) -> None:
        with self._lock:
            self._dir.mkdir(parents=True, exist_ok=True)
            with (self._dir / f"{kind}.jsonl").open("a", encoding="utf-8") as f:
                f.write(line + "\n")
