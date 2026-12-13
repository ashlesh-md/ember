"""One WebSocket connection = one ChatSession.

Responsibilities:
- parse + validate client frames
- run each generation as its own asyncio task so the socket keeps reading
  (cancel and ping work mid-stream)
- coalesce token deltas into fewer frames (less bridge traffic on the phone)
- run the safety layer on every message and every reply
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
from ..memory import MemoryService
from ..safety import Action, RuleClassifier, decide, helplines_for, safety_block
from . import protocol
from .history import InvalidHistory, build_turns
from .language import language_block
from .rate_limit import DeviceLimiter, TokenBucket

log = logging.getLogger(__name__)

MAX_CONCURRENT_GENERATIONS = 2
# A client that keeps sending frames we can't parse is broken or hostile: hang up.
MAX_BAD_FRAMES = 20
POLICY_VIOLATION = 1008


def _section(text: str) -> str:
    """A prompt section separated by a blank line, or nothing."""
    return f"\n\n{text}" if text else ""


class _SocketGone(Exception):
    """The client went away while we were sending: not a server error."""


class _ReplyBlocked(Exception):
    """Output moderation stopped the reply."""


class ChatSession:
    def __init__(
        self,
        ws: WebSocket,
        provider: LLMProvider,
        settings: Settings,
        limiter: DeviceLimiter | None = None,
        classifier: RuleClassifier | None = None,
        memory: MemoryService | None = None,
    ) -> None:
        self._ws = ws
        self._provider = provider
        self._settings = settings
        self._limiter = limiter
        self._classifier = classifier or RuleClassifier()
        self._memory = memory
        self._bucket = TokenBucket(settings.rate_burst, settings.rate_per_s)
        self._tasks: Dict[str, asyncio.Task] = {}
        self._send_lock = asyncio.Lock()
        self._bad_frames = 0
        self._closed = False

    async def run(self) -> None:
        await self._ws.accept()
        try:
            while not self._closed:
                message = await self._ws.receive()
                if message["type"] == "websocket.disconnect":
                    break
                await self._handle(message.get("text"))
        except (WebSocketDisconnect, _SocketGone):
            pass
        finally:
            self._closed = True
            for task in self._tasks.values():
                task.cancel()
            if self._tasks:
                await asyncio.gather(*self._tasks.values(), return_exceptions=True)

    async def _send(self, frame: dict) -> None:
        # Several generation tasks may write concurrently; serialise frames.
        async with self._send_lock:
            if self._closed:
                raise _SocketGone()
            try:
                await self._ws.send_json(frame)
            except (WebSocketDisconnect, RuntimeError) as e:
                self._closed = True
                raise _SocketGone() from e

    async def _reject(self, code: str, message: str) -> None:
        self._bad_frames += 1
        await self._send(protocol.error(code, message, retryable=False))
        if self._bad_frames >= MAX_BAD_FRAMES:
            log.warning("closing connection after %d bad frames", self._bad_frames)
            self._closed = True
            await self._ws.close(code=POLICY_VIOLATION)

    async def _handle(self, raw: str | None) -> None:
        if raw is None:  # binary frame: the protocol is JSON text only
            await self._reject("bad_frame", "Only text frames are supported.")
            return
        if len(raw) > protocol.MAX_FRAME_CHARS:
            await self._reject("too_large", "Message too large.")
            return
        try:
            frame = protocol.client_frame_adapter.validate_json(raw)
        except ValidationError:
            await self._reject("bad_frame", "Malformed message.")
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
        if self._limiter and frame.device_id:
            limited = self._limiter.check(frame.device_id)
            if limited == "rate_limited":
                await self._send(protocol.error("rate_limited", "You're sending messages too fast.", True, rid))
                return
            if limited == "daily_limit":
                hours = max(1, round(self._limiter.seconds_until_reset() / 3600))
                await self._send(protocol.error(
                    "daily_limit", f"You've reached today's message limit. It resets in about {hours} h.", False, rid,
                ))
                return
        try:
            turns = build_turns(frame.messages, self._settings.history_window, self._settings.max_message_chars)
        except InvalidHistory as e:
            await self._send(protocol.error("bad_history", str(e), False, rid))
            return

        # Input moderation. The rule stage is local and instant, so it runs before
        # generation; a model stage would run in parallel with it (TRD TR-2).
        decision = decide(self._classifier.classify(turns[-1].content), "input", frame.romance)
        if decision.action is Action.BLOCK:
            log.info("blocked input rid=%s", rid)
            await self._send(protocol.error("blocked_input", "That message can't be sent in Ember.", False, rid))
            return
        if decision.action is Action.CRISIS:
            log.info("crisis path rid=%s", rid)  # never log the message itself
            helplines = [h.to_wire() for h in helplines_for(frame.country)]
            await self._send(protocol.safety(rid, "crisis", helplines))

        system = (
            f"{system_prompt(character)}\n\nYou opened this conversation by saying: {character.text(frame.lang).greeting!r}"
            f"{_section(language_block(frame.lang))}"
            f"\n\n{safety_block(frame.romance)}"  # after the persona, so persona text can't override it
        )
        # Memory goes after the stable prefix so that prefix can be cached (TR-31).
        # Without a device id there is no one to remember.
        if self._memory and frame.device_id:
            context = await self._memory.context_for(frame.device_id, character.id, turns[-1].content)
            if context is not None:  # None: memory is off for this character
                if context:
                    system += f"\n\n{context}"
                # Nothing from a crisis message is kept, even outside the sensitive categories.
                if decision.action is not Action.CRISIS:
                    self._memory.note(frame.device_id, character.id, turns[-1].content)
        if decision.steer:
            system += f"\n\nFor this reply: {decision.steer}"
        task = asyncio.create_task(self._generate(rid, system, turns, frame.romance))
        self._tasks[rid] = task
        task.add_done_callback(lambda _t, rid=rid: self._tasks.pop(rid, None))

    async def _generate(self, rid: str, system: str, turns, romance: bool = True) -> None:
        seq = 0
        buffer = ""
        reply = ""
        last_flush = 0.0
        started_at = time.monotonic()

        async def flush() -> None:
            nonlocal seq, buffer, last_flush, reply
            if buffer:
                # Output moderation on everything the user would have seen so far
                # (TRD TR-3): nothing unchecked ever leaves the server.
                candidate = reply + buffer
                if decide(self._classifier.classify(candidate), "output", romance).action is Action.BLOCK:
                    raise _ReplyBlocked()
                reply = candidate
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
        except _SocketGone:
            log.info("client left mid-reply rid=%s", rid)
        except _ReplyBlocked:
            log.info("blocked output rid=%s", rid)
            try:
                await self._send(protocol.error("blocked_output", "This reply was removed.", False, rid))
            except _SocketGone:
                pass
        except LLMError as e:
            try:
                await self._send(protocol.error(e.code, str(e), e.retryable, rid))
            except _SocketGone:
                pass
        except Exception:
            log.exception("generation failed rid=%s", rid)
            try:
                await self._send(protocol.error("internal", "Something went wrong.", True, rid))
            except Exception:
                pass
