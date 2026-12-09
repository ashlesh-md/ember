"""One WebSocket connection = one ChatSession.

Responsibilities:
- parse + validate client frames
- run each generation as its own asyncio task so the socket keeps reading
  (cancel and ping work mid-stream)
- coalesce token deltas into fewer frames (less bridge traffic on the phone)
- clean up every in-flight generation when the socket closes
"""

from __future__ import annotations

import asyncio
import logging
import time
from typing import Dict

from fastapi import WebSocket, WebSocketDisconnect
from pydantic import ValidationError

from ..characters import get_character, system_prompt
from ..config import Settings
from ..llm import LLMError, LLMProvider, StreamEnd, TextDelta
from . import protocol
from .history import InvalidHistory, build_turns
from .rate_limit import TokenBucket

log = logging.getLogger(__name__)

MAX_CONCURRENT_GENERATIONS = 2


class ChatSession:
    def __init__(self, ws: WebSocket, provider: LLMProvider, settings: Settings) -> None:
        self._ws = ws
        self._provider = provider
        self._settings = settings
        self._bucket = TokenBucket(settings.rate_burst, settings.rate_per_s)
        self._tasks: Dict[str, asyncio.Task] = {}
        self._send_lock = asyncio.Lock()

    async def run(self) -> None:
        await self._ws.accept()
        try:
            while True:
                raw = await self._ws.receive_text()
                await self._handle(raw)
        except WebSocketDisconnect:
            pass
        finally:
            for task in self._tasks.values():
                task.cancel()
            if self._tasks:
                await asyncio.gather(*self._tasks.values(), return_exceptions=True)

    async def _send(self, frame: dict) -> None:
        # Several generation tasks may write concurrently; serialise frames.
        async with self._send_lock:
            await self._ws.send_json(frame)

    async def _handle(self, raw: str) -> None:
        try:
            frame = protocol.client_frame_adapter.validate_json(raw)
        except ValidationError:
            await self._send(protocol.error("bad_frame", "Malformed message.", retryable=False))
            return

        if isinstance(frame, protocol.Ping):
            await self._send(protocol.PONG)
        elif isinstance(frame, protocol.ChatCancel):
            task = self._tasks.get(frame.request_id)
            if task:
                task.cancel()
        elif isinstance(frame, protocol.ChatSend):
            await self._start_generation(frame)

    async def _start_generation(self, frame: protocol.ChatSend) -> None:
        rid = frame.request_id
        if rid in self._tasks:
            return  # duplicate send after a client retry: the original is still streaming

        character = get_character(frame.character_id)
        if character is None:
            await self._send(protocol.error("unknown_character", "Character not found.", False, rid))
            return
        if len(self._tasks) >= MAX_CONCURRENT_GENERATIONS:
            await self._send(protocol.error("busy", "Wait for the current reply to finish.", True, rid))
            return
        if not self._bucket.try_take():
            await self._send(protocol.error("rate_limited", "You're sending messages too fast.", True, rid))
            return
        try:
            turns = build_turns(frame.messages, self._settings.history_window, self._settings.max_message_chars)
        except InvalidHistory as e:
            await self._send(protocol.error("bad_history", str(e), False, rid))
            return

        system = f"{system_prompt(character)}\n\nYou opened this conversation by saying: {character.greeting!r}"
        task = asyncio.create_task(self._generate(rid, system, turns))
        self._tasks[rid] = task
        task.add_done_callback(lambda _t, rid=rid: self._tasks.pop(rid, None))

    async def _generate(self, rid: str, system: str, turns) -> None:
        seq = 0
        buffer = ""
        last_flush = 0.0
        started_at = time.monotonic()

        async def flush() -> None:
            nonlocal seq, buffer, last_flush
            if buffer:
                await self._send(protocol.delta(rid, seq, buffer))
                seq += 1
                buffer = ""
                last_flush = time.monotonic()

        try:
            await self._send(protocol.started(rid))
            async for event in self._provider.stream_reply(system, turns):
                if isinstance(event, TextDelta):
                    buffer += event.text
                    # First token goes out immediately (time-to-first-token is what
                    # users feel); after that, coalesce into ~25 frames/second.
                    if seq == 0 or time.monotonic() - last_flush >= self._settings.flush_interval_s:
                        await flush()
                elif isinstance(event, StreamEnd):
                    await flush()
                    await self._send(protocol.completed(rid, event.stop_reason, event.output_tokens))
                    log.info(
                        "reply rid=%s provider=%s frames=%d out_tokens=%d %.0fms",
                        rid, self._provider.name, seq, event.output_tokens,
                        (time.monotonic() - started_at) * 1000,
                    )
        except asyncio.CancelledError:
            # User tapped stop (or socket closed). Tell the client, if it's still there.
            try:
                await flush()
                await self._send(protocol.completed(rid, "cancelled", 0))
            except Exception:
                pass
        except LLMError as e:
            await self._send(protocol.error(e.code, str(e), e.retryable, rid))
        except Exception:
            log.exception("generation failed rid=%s", rid)
            try:
                await self._send(protocol.error("internal", "Something went wrong.", True, rid))
            except Exception:
                pass
