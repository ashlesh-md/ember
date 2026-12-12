import os

os.environ["LLM_PROVIDER"] = "mock"

import pytest
from fastapi.testclient import TestClient

from app.chat.rate_limit import DeviceLimiter
from app.feedback import FeedbackStore
from app.llm.mock_provider import MockProvider
from app.main import app


@pytest.fixture(autouse=True)
def fresh_state(tmp_path):
    # Process-wide state must not leak between tests.
    app.state.limiter = DeviceLimiter(burst=100, refill_per_s=100, daily_cap=1000)
    app.state.feedback = FeedbackStore(str(tmp_path / "feedback"))
    yield


@pytest.fixture
def client():
    app.state.provider = MockProvider(delay_s=0, seed=1)
    with TestClient(app) as c:
        yield c
