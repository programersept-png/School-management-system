import os
import secrets
from typing import Dict, List, Tuple

from dotenv import load_dotenv
from fastapi import Depends, FastAPI, Header, HTTPException

from .analysis import analyze_marks
from .answer_grading import grade_answer
from .classification import classify_message, detect_intent
from .report_comments import generate_report_comments
from .schemas import (
    AnswerGradeRequest,
    AnswerGradeResponse,
    ChatbotIntentRequest,
    ChatbotIntentResponse,
    MarksAnalysisRequest,
    MarksAnalysisResponse,
    MessageClassificationRequest,
    MessageClassificationResponse,
    ReportCommentsRequest,
    ReportCommentsResponse,
)

load_dotenv()
SERVICE_KEY = os.getenv("ML_SERVICE_KEY", "mubuga-local-ml-service")
app = FastAPI(title="Mubuga SMS ML Service", version="1.0.0")


def verify_service_key(x_ml_service_key: str = Header(default="")) -> None:
    if not secrets.compare_digest(x_ml_service_key, SERVICE_KEY):
        raise HTTPException(status_code=401, detail="Invalid ML service key")


@app.get("/health")
def health() -> Dict:
    return {"status": "ok", "service": "mubuga-ml", "version": "1.0.0"}


@app.post("/analyze/marks", response_model=MarksAnalysisResponse)
def marks_analysis(
    payload: MarksAnalysisRequest,
    _: None = Depends(verify_service_key),
) -> Dict:
    return analyze_marks(payload.records)


@app.post("/classify/message", response_model=MessageClassificationResponse)
def message_classification(
    payload: MessageClassificationRequest,
    _: None = Depends(verify_service_key),
) -> Dict:
    examples: List[Tuple[str, str]] = [
        (example.text, example.category) for example in payload.examples
    ]
    return classify_message(payload.text, examples)


@app.post("/chatbot/intent", response_model=ChatbotIntentResponse)
def chatbot_intent(
    payload: ChatbotIntentRequest,
    _: None = Depends(verify_service_key),
) -> Dict:
    return detect_intent(payload.text)


@app.post("/grade/answer", response_model=AnswerGradeResponse)
def answer_grading(
    payload: AnswerGradeRequest,
    _: None = Depends(verify_service_key),
) -> Dict:
    return grade_answer(payload)


@app.post("/report-card/comments", response_model=ReportCommentsResponse)
def report_card_comments(
    payload: ReportCommentsRequest,
    _: None = Depends(verify_service_key),
) -> Dict:
    return generate_report_comments(payload.context)
