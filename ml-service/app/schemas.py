from datetime import datetime
from typing import Dict, List, Optional

from pydantic import BaseModel, Field


class MarkObservation(BaseModel):
    student_id: str = Field(min_length=1, max_length=100)
    student_name: str = Field(min_length=1, max_length=200)
    class_name: str = Field(default="", max_length=100)
    subject: str = Field(min_length=1, max_length=120)
    term: str = Field(default="", max_length=80)
    percentage: float = Field(ge=0, le=100)
    assessed_at: Optional[datetime] = None


class MarksAnalysisRequest(BaseModel):
    records: List[MarkObservation] = Field(default_factory=list, max_length=10000)


class SubjectInsight(BaseModel):
    subject: str
    average: float
    latest: float
    trend: str
    risk: str
    predicted_next: Optional[float]
    confidence: float
    recommendation: str
    data_points: int


class StudentInsight(BaseModel):
    student_id: str
    student_name: str
    class_name: str
    average: float
    risk: str
    subjects: List[SubjectInsight]


class MarksAnalysisResponse(BaseModel):
    model_version: str
    records_analyzed: int
    students: List[StudentInsight]


class LabeledMessage(BaseModel):
    text: str = Field(min_length=1, max_length=2000)
    category: str = Field(min_length=1, max_length=80)


class MessageClassificationRequest(BaseModel):
    text: str = Field(min_length=1, max_length=5000)
    examples: List[LabeledMessage] = Field(default_factory=list, max_length=1000)


class MessageClassificationResponse(BaseModel):
    category: str
    confidence: float
    needs_review: bool
    model_version: str


class ChatbotIntentRequest(BaseModel):
    text: str = Field(min_length=1, max_length=500)


class ChatbotIntentResponse(BaseModel):
    intent: str
    confidence: float
    slots: Dict[str, str]


class ReportCommentSuggestions(BaseModel):
    strengths: str = Field(max_length=600)
    improvements: str = Field(max_length=800)
    practical_work: str = Field(max_length=600)
    conduct: str = Field(max_length=600)
    class_teacher_remarks: str = Field(max_length=1200)


class ReportCommentsRequest(BaseModel):
    context: Dict


class ReportCommentsResponse(BaseModel):
    suggestions: ReportCommentSuggestions
    source: str = "ai"
    model: str


class AnswerGradeRequest(BaseModel):
    question: str = Field(min_length=1, max_length=5000)
    answer: str = Field(min_length=1, max_length=5000)
    maximum_marks: float = Field(gt=0, le=1000)
    rubric: str = Field(default="", max_length=5000)


class AnswerGradeResponse(BaseModel):
    suggested_marks: float = Field(ge=0)
    feedback: str = Field(min_length=1, max_length=2000)
    confidence: float = Field(ge=0, le=1)
    model_version: str = Field(min_length=1, max_length=100)
