from collections import defaultdict
from typing import Dict, List, Tuple

import numpy as np
from sklearn.linear_model import LinearRegression

from .schemas import MarkObservation

MODEL_VERSION = "marks-linear-regression-v1"
RISK_RANK = {"low": 0, "moderate": 1, "high": 2, "insufficient_data": 3}


def _recommendation(trend: str, risk: str, data_points: int) -> str:
    if data_points < 3:
        return "Collect more assessment results before making a prediction."
    if risk == "high":
        return "Schedule a progress review and provide targeted subject support."
    if risk == "moderate":
        return "Provide additional practice and monitor the next assessment."
    if trend == "improving":
        return "Continue the current study approach and reinforce good progress."
    return "Maintain the current study routine and review any difficult topics."


def _analyze_subject(subject: str, observations: List[MarkObservation]) -> Dict:
    percentages = [observation.percentage for observation in observations]
    data_points = len(percentages)
    average = round(float(np.mean(percentages)), 1)
    latest = round(percentages[-1], 1)
    predicted_next = None
    confidence = 0.2

    if data_points >= 3:
        x = np.arange(data_points).reshape(-1, 1)
        model = LinearRegression().fit(x, np.asarray(percentages))
        slope = float(model.coef_[0])
        predicted_next = round(float(np.clip(latest + slope, 0, 100)), 1)
        confidence = round(min(0.95, 0.45 + (data_points * 0.1)), 2)
        trend = "improving" if slope >= 1.5 else "declining" if slope <= -1.5 else "stable"
    else:
        slope = 0.0
        trend = "insufficient_data"

    if data_points < 3:
        risk = "insufficient_data"
    elif average < 40 or (slope <= -3 and latest < 50):
        risk = "high"
    elif average < 55 or slope <= -1.5:
        risk = "moderate"
    else:
        risk = "low"

    return {
        "subject": subject,
        "average": average,
        "latest": latest,
        "trend": trend,
        "risk": risk,
        "predicted_next": predicted_next,
        "confidence": confidence,
        "recommendation": _recommendation(trend, risk, data_points),
        "data_points": data_points,
    }


def analyze_marks(records: List[MarkObservation]) -> Dict:
    grouped: Dict[Tuple[str, str], List[MarkObservation]] = defaultdict(list)
    student_details: Dict[str, Tuple[str, str]] = {}

    for record in records:
        grouped[(record.student_id, record.subject)].append(record)
        student_details[record.student_id] = (record.student_name, record.class_name)

    students = []
    for student_id, (student_name, class_name) in student_details.items():
        subject_insights = [
            _analyze_subject(subject, observations)
            for (record_student_id, subject), observations in grouped.items()
            if record_student_id == student_id
        ]
        subject_insights.sort(key=lambda insight: insight["subject"].lower())
        student_records = [record for record in records if record.student_id == student_id]
        overall_average = round(
            float(np.mean([record.percentage for record in student_records])), 1
        )
        highest_risk = max(
            (insight["risk"] for insight in subject_insights),
            key=lambda risk: RISK_RANK[risk],
            default="insufficient_data",
        )
        students.append({
            "student_id": student_id,
            "student_name": student_name,
            "class_name": class_name,
            "average": overall_average,
            "risk": highest_risk,
            "subjects": subject_insights,
        })

    students.sort(key=lambda student: (student["class_name"], student["student_name"].lower()))
    return {
        "model_version": MODEL_VERSION,
        "records_analyzed": len(records),
        "students": students,
    }
