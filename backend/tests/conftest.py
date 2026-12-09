import os

os.environ["LLM_PROVIDER"] = "mock"

import pytest
from fastapi.testclient import TestClient

from app.llm.mock_provider import MockProvider
from app.main import app


@pytest.fixture
def client():
    app.state.provider = MockProvider(delay_s=0, seed=1)
    with TestClient(app) as c:
        yield c
