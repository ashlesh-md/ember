"""FastAPI entrypoint: REST for the catalog and feedback, WebSocket for real-time chat."""

from __future__ import annotations

import logging
import os

from fastapi import FastAPI, HTTPException, WebSocket
from fastapi.middleware.cors import CORSMiddleware

from .characters import get_character, list_characters
from .chat.rate_limit import DeviceLimiter
from .chat.session import ChatSession
from .config import get_settings
from .feedback import FeedbackStore, Rating, Report
from .llm import create_provider

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")

settings = get_settings()
app = FastAPI(title="Ember API", version="1.0.0")
app.state.provider = create_provider(settings)
app.state.limiter = DeviceLimiter(settings.rate_burst, settings.rate_per_s, settings.daily_message_cap)
app.state.feedback = FeedbackStore(settings.feedback_dir)

# Native apps don't need CORS; this is only for the Expo web build during development.
app.add_middleware(
    CORSMiddleware,
    allow_origins=[o for o in os.getenv("CORS_ORIGINS", "http://localhost:8081").split(",") if o],
    allow_methods=["GET", "POST"],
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


@app.post("/v1/ratings", status_code=201)
async def rate(rating: Rating) -> dict:
    return {"id": await app.state.feedback.append("ratings", rating)}


@app.post("/v1/reports", status_code=201)
async def report(report: Report) -> dict:
    return {"id": await app.state.feedback.append("reports", report)}


@app.websocket("/v1/chat")
async def chat(ws: WebSocket) -> None:
    await ChatSession(ws, app.state.provider, settings, app.state.limiter).run()
