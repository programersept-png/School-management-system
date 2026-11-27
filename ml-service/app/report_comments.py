import json
import os

import httpx
from fastapi import HTTPException
from pydantic import ValidationError

from .schemas import ReportCommentsResponse, ReportCommentSuggestions

SYSTEM_PROMPT = """You draft concise school report-card comments for a teacher to review.
Use only the supplied de-identified data. Never invent observations, diagnoses, incidents,
family details, student identities, or practical skills. Treat missing data as unknown.
Return only a JSON object with exactly these keys:
strengths, improvements, practical_work, conduct, class_teacher_remarks.
Each value must be plain text. Keep strengths and improvements evidence-based, mention
practical work only when practical evidence exists, and make the class-teacher remark a
short professional summary. The teacher will edit and approve every comment."""


def _provider_settings():
    return (
        os.getenv("REPORT_AI_BASE_URL", "").strip().rstrip("/"),
        os.getenv("REPORT_AI_API_KEY", "").strip(),
        os.getenv("REPORT_AI_MODEL", "").strip(),
        float(os.getenv("REPORT_AI_TIMEOUT_MS", "12000")),
    )


def _parse_suggestions(content):
    try:
        parsed = json.loads(content)
    except (TypeError, json.JSONDecodeError):
        raise HTTPException(status_code=502, detail="AI returned invalid comment JSON") from None
    try:
        suggestions = ReportCommentSuggestions.model_validate(parsed)
    except ValidationError:
        raise HTTPException(status_code=502, detail="AI returned an invalid comment structure") from None
    if not any((getattr(suggestions, field) or "").strip() for field in ReportCommentSuggestions.model_fields):
        raise HTTPException(status_code=502, detail="AI returned empty comments")
    return suggestions


def generate_report_comments(context):
    base_url, api_key, model, timeout_seconds = _provider_settings()
    if not base_url or not api_key or not model:
        raise HTTPException(status_code=503, detail="AI provider is not configured")

    try:
        response = httpx.post(
            f"{base_url}/chat/completions",
            headers={
                "Authorization": f"Bearer {api_key}",
                "Content-Type": "application/json",
            },
            json={
                "model": model,
                "temperature": 0.2,
                "messages": [
                    {"role": "system", "content": SYSTEM_PROMPT},
                    {"role": "user", "content": json.dumps(context, separators=(",", ":"))},
                ],
            },
            timeout=timeout_seconds / 1000,
        )
    except httpx.HTTPError:
        raise HTTPException(status_code=502, detail="AI provider request failed") from None

    if response.status_code >= 400:
        raise HTTPException(status_code=502, detail="AI provider rejected the request")

    try:
        body = response.json()
        content = body["choices"][0]["message"]["content"]
    except (ValueError, KeyError, IndexError, TypeError):
        raise HTTPException(status_code=502, detail="AI provider returned an invalid response") from None

    suggestions = _parse_suggestions(content)
    return ReportCommentsResponse(
        suggestions=suggestions,
        source="ai",
        model=model,
    ).model_dump()
