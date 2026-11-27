import json

import httpx
import pytest
from fastapi import HTTPException

from app.report_comments import generate_report_comments


@pytest.fixture
def provider_env(monkeypatch):
    monkeypatch.setenv("REPORT_AI_BASE_URL", "https://provider.example/v1")
    monkeypatch.setenv("REPORT_AI_API_KEY", "test-secret")
    monkeypatch.setenv("REPORT_AI_MODEL", "test-model")
    monkeypatch.setenv("REPORT_AI_TIMEOUT_MS", "12000")


def _response(status_code, body):
    request = httpx.Request("POST", "https://provider.example/v1/chat/completions")
    return httpx.Response(status_code, json=body, request=request)


def test_requires_explicit_provider_configuration(monkeypatch):
    for name in ("REPORT_AI_BASE_URL", "REPORT_AI_API_KEY", "REPORT_AI_MODEL"):
        monkeypatch.delenv(name, raising=False)
    with pytest.raises(HTTPException) as error:
        generate_report_comments({"term": "Term 1"})
    assert error.value.status_code == 503


def test_returns_validated_suggestions_without_logging_learner_data(provider_env, monkeypatch, caplog):
    suggestions = {
        "strengths": "Consistent effort.",
        "improvements": "Practise worked examples.",
        "practical_work": "No practical evidence is recorded.",
        "conduct": "Verify against school records.",
        "class_teacher_remarks": "Continue practising.",
    }
    captured = {}

    def fake_post(url, **kwargs):
        captured["url"] = url
        captured["kwargs"] = kwargs
        return _response(200, {"choices": [{"message": {"content": json.dumps(suggestions)}}]})

    monkeypatch.setattr(httpx, "post", fake_post)
    result = generate_report_comments({"term": "Term 1", "overall": {"percentage": 72.5}})

    assert result["source"] == "ai"
    assert result["suggestions"] == suggestions
    assert captured["url"] == "https://provider.example/v1/chat/completions"
    assert captured["kwargs"]["headers"]["Authorization"] == "Bearer test-secret"
    assert captured["kwargs"]["json"]["model"] == "test-model"
    assert "72.5" in captured["kwargs"]["json"]["messages"][1]["content"]
    assert "test-secret" not in caplog.text
    assert "72.5" not in caplog.text


@pytest.mark.parametrize("content", ["not-json", "{}", json.dumps({
    "strengths": "Only one field"
})])
def test_rejects_invalid_or_incomplete_ai_output(provider_env, monkeypatch, content):
    monkeypatch.setattr(
        httpx,
        "post",
        lambda *args, **kwargs: _response(200, {"choices": [{"message": {"content": content}}]}),
    )
    with pytest.raises(HTTPException) as error:
        generate_report_comments({"term": "Term 1"})
    assert error.value.status_code == 502


def test_rejects_provider_failures_without_exposing_response_content(provider_env, monkeypatch):
    monkeypatch.setattr(
        httpx,
        "post",
        lambda *args, **kwargs: _response(401, {"error": "sensitive provider detail"}),
    )
    with pytest.raises(HTTPException) as error:
        generate_report_comments({"term": "Term 1"})
    assert error.value.status_code == 502
    assert "sensitive provider detail" not in str(error.value)
