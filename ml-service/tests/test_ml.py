from datetime import datetime, timedelta

import pytest
from fastapi import HTTPException

from app.analysis import analyze_marks
from app.answer_grading import _parse_result, grade_answer
from app.classification import classify_message, detect_intent
from app.schemas import AnswerGradeRequest, MarkObservation


def _marks(values):
    start = datetime(2026, 1, 1)
    return [
        MarkObservation(
            student_id="student-1",
            student_name="Test Student",
            class_name="S1A",
            subject="Mathematics",
            term="Term 1",
            percentage=value,
            assessed_at=start + timedelta(days=index * 7),
        )
        for index, value in enumerate(values)
    ]


def test_marks_analysis_detects_declining_performance():
    result = analyze_marks(_marks([80, 60, 40]))
    insight = result["students"][0]["subjects"][0]
    assert insight["trend"] == "declining"
    assert insight["risk"] == "high"
    assert insight["predicted_next"] < 40


def test_marks_analysis_requires_history_for_prediction():
    result = analyze_marks(_marks([70, 75]))
    insight = result["students"][0]["subjects"][0]
    assert insight["trend"] == "insufficient_data"
    assert insight["predicted_next"] is None


def test_message_classifier_recognizes_examination():
    result = classify_message("Final examination starts on Monday")
    assert result["category"] == "Examination"


def test_intent_classifier_recognizes_marks_question():
    result = detect_intent("What are my marks?")
    assert result["intent"] == "marks"


def test_answer_grade_parser_bounds_scores_and_accepts_fenced_json():
    content = """```json
    {"suggested_marks": 12, "feedback": "Clear working.", "confidence": 0.9, "model_version": "grader"}
    ```"""
    result = _parse_result(content, 10)
    assert result.suggested_marks == 10
    assert result.feedback == "Clear working."
    assert result.confidence == 0.9


def test_answer_grade_parser_rejects_invalid_json_and_structure():
    with pytest.raises(HTTPException):
        _parse_result("not json", 10)
    with pytest.raises(HTTPException):
        _parse_result('{"suggested_marks": 5}', 10)


def test_answer_grading_uses_the_configured_provider(monkeypatch):
    payload = AnswerGradeRequest(
        question="Explain photosynthesis.",
        answer="Plants use light to make food.",
        maximum_marks=10,
        rubric="Award marks for light, food, and chlorophyll.",
    )

    class Response:
        status_code = 200

        def json(self):
            return {
                "choices": [{
                    "message": {
                        "content": '{"suggested_marks": 7.5, "feedback": "Accurate but incomplete.", "confidence": 0.8, "model_version": "provider-model"}'
                    }
                }]
            }

    monkeypatch.setattr("app.answer_grading._provider_settings", lambda: ("https://provider.test", "secret", "grader-model", 1000))
    monkeypatch.setattr("app.answer_grading.httpx.post", lambda *args, **kwargs: Response())
    result = grade_answer(payload)
    assert result["suggested_marks"] == 7.5
    assert result["model_version"] == "grader-model"
