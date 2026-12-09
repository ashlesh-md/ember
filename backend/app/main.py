"""FastAPI entrypoint: REST for the catalog, WebSocket for real-time chat."""

from __future__ import annotations

import logging
import os

from fastapi import FastAPI, HTTPException, WebSocket
from fastapi.middleware.cors import CORSMiddleware

from .characters import get_character, list_characters
from .chat.session import ChatSession
from .config import get_settings
from .llm import create_provider

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")

settings = get_settings()
app = FastAPI(title="Ember API", version="1.0.0")
app.state.provider = create_provider(settings)

# Native apps don't need CORS; this is only for the Expo web build during development.
app.add_middleware(
    CORSMiddleware,
    allow_origins=[o for o in os.getenv("CORS_ORIGINS", "http://localhost:8081").split(",") if o],
    allow_methods=["GET"],
    allow_headers=["*"],
)


@app.get("/health")
async def health() -> dict:
    return {"status": "ok", "provider": app.state.provider.name}


@app.get("/v1/characters")
async def characters() -> dict:
    return {"characters": [c.public() for c in list_characters()]}


@app.get("/v1/characters/{character_id}")
async def character(character_id: str) -> dict:
    c = get_character(character_id)
    if c is None:
        raise HTTPException(status_code=404, detail="Character not found")
    return c.public()


@app.websocket("/v1/chat")
async def chat(ws: WebSocket) -> None:
    await ChatSession(ws, app.state.provider, settings).run()
