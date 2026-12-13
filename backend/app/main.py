"""FastAPI entrypoint: REST for the catalog and feedback, WebSocket for real-time chat."""

from __future__ import annotations

import logging
import os
from contextlib import asynccontextmanager

from typing import Optional

from fastapi import Depends, FastAPI, Header, HTTPException, Request, Response, WebSocket
from pydantic import BaseModel, Field
from fastapi.middleware.cors import CORSMiddleware

from .characters import catalog, get_character
from .chat.rate_limit import DeviceLimiter
from .chat.session import ChatSession
from .config import get_settings
from .feedback import FeedbackStore, Rating, Report
from .llm import create_provider
from .memory import ClaudeExtractor, Memory, MemoryService, MemoryStore, RuleExtractor
from .memory.models import MAX_MEMORY_CHARS, Category
from .memory.store import DEVICE_ID

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")

settings = get_settings()


@asynccontextmanager
async def lifespan(app: FastAPI):
    yield
    await app.state.memory.close()  # pending idle timers


app = FastAPI(title="Ember API", version="1.1.0", lifespan=lifespan)
app.state.provider = create_provider(settings)
app.state.limiter = DeviceLimiter(settings.rate_burst, settings.rate_per_s, settings.daily_message_cap)
app.state.feedback = FeedbackStore(settings.feedback_dir)
app.state.memory = MemoryService(
    MemoryStore(settings.memory_dir),
    ClaudeExtractor(settings.memory_model) if settings.llm_provider == "anthropic" else RuleExtractor(),
    settings.memory_idle_s,
)

# Native apps don't need CORS; this is only for the Expo web build during development.
app.add_middleware(
    CORSMiddleware,
    allow_origins=[o for o in os.getenv("CORS_ORIGINS", "http://localhost:8081").split(",") if o],
    allow_methods=["GET", "POST", "PATCH", "PUT", "DELETE"],
    allow_headers=["*"],
)


@app.get("/health")
async def health() -> dict:
    return {"status": "ok", "provider": app.state.provider.name}


@app.get("/v1/characters")
async def characters(request: Request, response: Response, lang: Optional[str] = None):
    # Revalidate every time, but skip the body when the app already has this version (TR-32).
    # Each language is its own version: `lang` picks the text (FR-12.1), unknown ones get English.
    current = catalog()
    etag = current.etag_for(lang)
    headers = {"ETag": etag, "Cache-Control": "no-cache"}
    if etag in request.headers.get("if-none-match", ""):
        return Response(status_code=304, headers=headers)
    response.headers.update(headers)
    return {"characters": current.public(lang)}


@app.get("/v1/characters/{character_id}")
async def character(character_id: str, lang: Optional[str] = None) -> dict:
    c = get_character(character_id)
    if c is None:
        raise HTTPException(status_code=404, detail="Character not found")
    lang = catalog().language(lang)
    return c.public(lang, catalog().tag_labels.get(lang))


@app.post("/v1/ratings", status_code=201)
async def rate(rating: Rating) -> dict:
    return {"id": await app.state.feedback.append("ratings", rating)}


@app.post("/v1/reports", status_code=201)
async def report(report: Report) -> dict:
    return {"id": await app.state.feedback.append("reports", report)}


# --- Memory (PRD F6) ---------------------------------------------------------
# The device id travels in a header, never the URL, so it stays out of access logs.
# It stands in for the user until accounts (F3) replace it with a verified token.


def device_id(x_device_id: str = Header(...)) -> str:
    if not DEVICE_ID.match(x_device_id):
        raise HTTPException(status_code=400, detail="Invalid device id")
    return x_device_id


def known_character(character_id: str) -> str:
    if get_character(character_id) is None:
        raise HTTPException(status_code=404, detail="Character not found")
    return character_id


class NewMemory(BaseModel):
    text: str = Field(min_length=1, max_length=MAX_MEMORY_CHARS)
    category: Category = "other"


class MemoryEdit(BaseModel):
    text: str = Field(min_length=1, max_length=MAX_MEMORY_CHARS)


class MemorySetting(BaseModel):
    enabled: bool


def _store() -> MemoryStore:
    return app.state.memory.store


@app.get("/v1/characters/{character_id}/memories")
async def list_memories(character_id: str = Depends(known_character), device: str = Depends(device_id)) -> dict:
    store = _store()
    return {
        "enabled": store.enabled(device, character_id),
        "memories": [m.model_dump() for m in store.list(device, character_id)],
    }


@app.post("/v1/characters/{character_id}/memories", status_code=201)
async def add_memory(body: NewMemory, character_id: str = Depends(known_character),
                     device: str = Depends(device_id)) -> dict:
    memory: Optional[Memory] = _store().add(device, character_id, body.text, body.category, importance=4)
    if memory is None:
        raise HTTPException(status_code=422, detail="Memory is empty")
    return memory.model_dump()


@app.put("/v1/characters/{character_id}/memory")
async def set_memory(body: MemorySetting, character_id: str = Depends(known_character),
                     device: str = Depends(device_id)) -> dict:
    _store().set_enabled(device, character_id, body.enabled)
    return {"enabled": body.enabled}


@app.delete("/v1/characters/{character_id}/memories", status_code=204)
async def forget_all(character_id: str = Depends(known_character), device: str = Depends(device_id)) -> Response:
    _store().clear(device, character_id)
    return Response(status_code=204)


@app.patch("/v1/memories/{memory_id}")
async def edit_memory(memory_id: str, body: MemoryEdit, device: str = Depends(device_id)) -> dict:
    memory = _store().update(device, memory_id, body.text)
    if memory is None:
        raise HTTPException(status_code=404, detail="Memory not found")
    return memory.model_dump()


@app.delete("/v1/memories/{memory_id}", status_code=204)
async def delete_memory(memory_id: str, device: str = Depends(device_id)) -> Response:
    if not _store().delete(device, memory_id):
        raise HTTPException(status_code=404, detail="Memory not found")
    return Response(status_code=204)


@app.websocket("/v1/chat")
async def chat(ws: WebSocket) -> None:
    await ChatSession(ws, app.state.provider, settings, app.state.limiter, memory=app.state.memory).run()
