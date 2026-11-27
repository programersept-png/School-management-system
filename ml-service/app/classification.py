import re
from typing import Dict, Iterable, List, Tuple

from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import make_pipeline

MESSAGE_CATEGORIES = {"Academic", "Examination", "Meeting", "Attendance", "General"}
MESSAGE_MODEL_VERSION = "message-tfidf-logreg-v1"
INTENT_MODEL_VERSION = "intent-tfidf-logreg-v1"

MESSAGE_EXAMPLES = [
    ("Mathematics assignment is due tomorrow", "Academic"),
    ("Complete the reading exercise before class", "Academic"),
    ("The mathematics test starts on Monday", "Examination"),
    ("Examination timetable has been published", "Examination"),
    ("Parents meeting is on Friday", "Meeting"),
    ("Staff meeting begins at nine", "Meeting"),
    ("Attendance register must be submitted today", "Attendance"),
    ("Your child was absent yesterday", "Attendance"),
    ("School will be closed tomorrow", "General"),
    ("Thank you for your cooperation", "General"),
    ("Science project feedback is now available", "Academic"),
    ("Final exams begin next week", "Examination"),
    ("Class representatives should attend the briefing", "Meeting"),
    ("Late arrival was recorded this morning", "Attendance"),
    ("Please review the updated school calendar", "General"),
]

INTENT_EXAMPLES = [
    ("hi", "greeting"),
    ("hello", "greeting"),
    ("good morning", "greeting"),
    ("muraho", "greeting"),
    ("who are you", "identity"),
    ("what is your name", "identity"),
    ("thank you", "thanks"),
    ("thanks for your help", "thanks"),
    ("what are my marks", "marks"),
    ("show my scores", "marks"),
    ("how did I perform", "marks"),
    ("show my results", "marks"),
    ("summarize academic performance", "marks"),
    ("give me a performance summary", "marks"),
    ("which subjects need support", "marks"),
    ("which students need academic support", "marks"),
    ("predict my next result", "marks"),
    ("show performance trends for S2", "marks"),
    ("what is my attendance", "attendance"),
    ("how many times was I absent", "attendance"),
    ("was I present today", "attendance"),
    ("what is my position", "position"),
    ("where am I ranked", "position"),
    ("what is my timetable", "timetable"),
    ("show my class schedule", "timetable"),
    ("how do I send a message", "messages"),
    ("open my inbox", "messages"),
    ("contact my teacher", "messages"),
    ("download my report", "reports"),
    ("export results to csv", "reports"),
    ("how do I create an assessment", "assessments"),
    ("enter student scores", "assessments"),
    ("show behaviour incidents", "behaviour"),
    ("record a discipline incident", "behaviour"),
    ("update my profile", "profile"),
    ("change my password", "profile"),
    ("show my classes", "classes"),
    ("view student records", "classes"),
    ("manage staff accounts", "staff"),
    ("create a teacher account", "staff"),
    ("help me", "help"),
    ("what can you do", "help"),
    ("how do I use the portal", "help"),
    ("goodbye", "goodbye"),
    ("see you later", "goodbye"),
]

_message_classifier = None
_message_examples_signature = None
_intent_classifier = None

INTENT_KEYWORDS = {
    "greeting": ["hi", "hello", "hey", "muraho", "bonjour"],
    "identity": ["who are you", "your name"],
    "thanks": ["thank", "thanks"],
    "marks": ["mark", "score", "grade", "result", "performance", "support subject", "need support", "weak subject", "struggling", "academic summary", "summarize", "predict"],
    "attendance": ["attendance", "absent", "present", "late"],
    "position": ["position", "rank"],
    "timetable": ["timetable", "schedule"],
    "messages": ["message", "inbox", "contact"],
    "reports": ["report", "download", "export", "csv"],
    "assessments": ["assessment", "assignment", "quiz", "exam"],
    "behaviour": ["behaviour", "behavior", "incident", "discipline"],
    "profile": ["profile", "password", "account", "setting"],
    "classes": ["class", "student record"],
    "staff": ["staff", "teacher account"],
    "help": ["help", "how do i", "what can you"],
    "goodbye": ["bye", "goodbye"],
}


def _fit_classifier(examples: Iterable[Tuple[str, str]]):
    texts, labels = zip(*examples)
    classifier = make_pipeline(
        TfidfVectorizer(ngram_range=(1, 2), sublinear_tf=True, max_features=6000),
        LogisticRegression(max_iter=1000, class_weight="balanced", C=4.0),
    )
    classifier.fit(list(texts), list(labels))
    return classifier


def classify_message(text: str, examples: Iterable[Tuple[str, str]] = ()) -> Dict:
    global _message_classifier, _message_examples_signature

    reviewed_examples = [
        (example_text.strip(), category)
        for example_text, category in examples
        if example_text.strip() and category in MESSAGE_CATEGORIES
    ]
    signature = tuple(sorted(set(reviewed_examples)))
    if _message_classifier is None or signature != _message_examples_signature:
        _message_classifier = _fit_classifier(MESSAGE_EXAMPLES + reviewed_examples)
        _message_examples_signature = signature

    probabilities = _message_classifier.predict_proba([text])[0]
    classes = _message_classifier.classes_
    best_index = int(probabilities.argmax())
    confidence = round(float(probabilities[best_index]), 3)
    return {
        "category": str(classes[best_index]),
        "confidence": confidence,
        "needs_review": confidence < 0.65,
        "model_version": MESSAGE_MODEL_VERSION,
    }


def detect_intent(text: str) -> Dict:
    global _intent_classifier

    if _intent_classifier is None:
        _intent_classifier = _fit_classifier(INTENT_EXAMPLES)

    probabilities = _intent_classifier.predict_proba([text])[0]
    classes = _intent_classifier.classes_
    best_index = int(probabilities.argmax())
    confidence = round(float(probabilities[best_index]), 3)
    intent = str(classes[best_index]) if confidence >= 0.42 else "unknown"
    if intent == "unknown":
        normalized = text.lower()
        intent = next(
            (
                label
                for label, keywords in INTENT_KEYWORDS.items()
                if any(keyword in normalized for keyword in keywords)
            ),
            "unknown",
        )
    slots: Dict[str, str] = {}

    term_match = re.search(r"\bterm\s*([1-4])\b", text, flags=re.IGNORECASE)
    if term_match:
        slots["term"] = f"Term {term_match.group(1)}"

    class_match = re.search(
        r"\b(S[1-6][A-Z]?|L\d(?:\s*SOD[AB]?)?)\b",
        text,
        flags=re.IGNORECASE,
    )
    if class_match:
        slots["class"] = class_match.group(1).upper()

    return {"intent": intent, "confidence": confidence, "slots": slots}
