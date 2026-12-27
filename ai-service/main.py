import os
import re
import hashlib
from fastapi import FastAPI, Header, HTTPException
from pydantic import BaseModel, Field
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import Pipeline
import fitz

app = FastAPI(title="SupportFlow AI", version="1.0.0")
INTERNAL_SECRET = os.getenv("INTERNAL_SERVICE_SECRET", "development-internal-service-secret")

class TextRequest(BaseModel):
    text: str = Field(min_length=1, max_length=100000)
    organization_id: str = "default"

class PriorityRequest(BaseModel):
    text: str
    sentiment: str = "neutral"
    urgency: str = "medium"
    organization_id: str = "default"

class SummarizeRequest(BaseModel):
    conversation: str = Field(min_length=1, max_length=100000)

class ResponseRequest(BaseModel):
    text: str
    tone: str = "professional"
    retrieved_context: list[str] = []

CATEGORIES = [
    "Technical issue", "Payment issue", "Account issue", "Security issue",
    "Refund request", "Product inquiry", "Service complaint", "General support"
]
TRAIN_TEXT = [
    "application crashes and API error", "server timeout connection failed",
    "charge declined invoice payment", "refund and billing charge",
    "cannot login reset password account", "account access locked",
    "data breach phishing suspicious login", "unauthorized access security",
    "cancel refund request money back", "product refund order",
    "plan features product pricing", "which product option",
    "bad service agent complaint", "service is slow and disappointing",
    "how does general support work", "general question help"
]
TRAIN_LABELS = [
    "Technical issue", "Technical issue", "Payment issue", "Refund request",
    "Account issue", "Account issue", "Security issue", "Security issue",
    "Refund request", "Refund request", "Product inquiry", "Product inquiry",
    "Service complaint", "Service complaint", "General support", "General support"
]

classifier = Pipeline([
    ("tfidf", TfidfVectorizer(ngram_range=(1, 2), stop_words="english")),
    ("logistic", LogisticRegression(max_iter=1000, random_state=42))
])
classifier.fit(TRAIN_TEXT, TRAIN_LABELS)

def verify_internal(secret: str | None):
    if secret != INTERNAL_SECRET:
        raise HTTPException(status_code=401, detail="Invalid internal service credentials")

@app.get("/health")
def health():
    return {"status": "ok"}

@app.get("/ready")
def ready():
    return {"status": "ready", "classifier": "trained"}

@app.post("/v1/classify")
def classify(req: TextRequest, x_internal_secret: str | None = Header(default=None)):
    verify_internal(x_internal_secret)
    clean = re.sub(r"<[^>]+>", " ", req.text.lower())
    predicted = classifier.predict([clean])[0]
    probabilities = classifier.predict_proba([clean])[0]
    confidence = round(float(max(probabilities)), 4)
    return {"category": predicted, "confidence": confidence, "model_version": "tfidf-logreg-v1"}

@app.post("/v1/sentiment")
def sentiment(req: TextRequest, x_internal_secret: str | None = Header(default=None)):
    verify_internal(x_internal_secret)
    text = req.text.lower()
    positive = sum(word in text for word in ["great", "thanks", "excellent", "resolved", "love"])
    negative = sum(word in text for word in ["bad", "broken", "angry", "terrible", "failed", "refund", "urgent"])
    score = (positive - negative) / max(positive + negative, 1)
    label = "positive" if score > 0.2 else "negative" if score < -0.2 else "neutral"
    confidence = round(min(0.99, 0.5 + abs(score) * 0.5), 4)
    return {"sentiment": label, "confidence": confidence, "score": round(score, 4)}

@app.post("/v1/predict-priority")
def priority(req: PriorityRequest, x_internal_secret: str | None = Header(default=None)):
    verify_internal(x_internal_secret)
    text = req.text.lower()
    risk = req.sentiment == "negative"
    urgent = req.urgency.lower() in ("high", "critical") or any(w in text for w in ["breach", "down", "outage", "unauthorized", "data leak"])
    priority_label = "CRITICAL" if urgent and ("breach" in text or "outage" in text) else "HIGH" if urgent or risk else "MEDIUM" if req.urgency.lower() == "medium" else "LOW"
    return {"priority": priority_label, "confidence": 0.82 if urgent else 0.68, "rules_applied": ["security outage keywords", "sentiment", "customer urgency"]}

@app.post("/v1/summarize")
def summarize(req: SummarizeRequest, x_internal_secret: str | None = Header(default=None)):
    verify_internal(x_internal_secret)
    sentences = [s.strip() for s in re.split(r"(?<=[.!?])\s+", req.conversation) if s.strip()]
    first = sentences[0][:500] if sentences else "No conversation details provided."
    return {
        "summary": first,
        "customer_problem": first,
        "troubleshooting_performed": [],
        "important_details": [],
        "pending_actions": [],
        "suggested_next_steps": ["Review the full conversation", "Ask for missing reproduction details", "Provide an actionable resolution"]
    }

@app.post("/v1/generate-response")
def generate_response(req: ResponseRequest, x_internal_secret: str | None = Header(default=None)):
    verify_internal(x_internal_secret)
    context = "\n".join(req.retrieved_context[:5])
    if not context:
        answer = "I understand the issue you described. I do not have enough information in the knowledge base to confirm a definitive resolution; please share the relevant account or reproduction details."
    else:
        answer = f"Thank you for the details. Based on our support information, here is the recommended next step: {context[:500]}"
    if req.tone == "concise":
        answer = answer[:300]
    return {"response": answer, "citations": [], "requires_human_approval": True, "provider": "deterministic-fallback"}

@app.post("/v1/embed")
def embed(req: TextRequest, x_internal_secret: str | None = Header(default=None)):
    verify_internal(x_internal_secret)
    return {"vectors": [[float((sum(map(ord, req.text.lower())) % 100) / 100), float((len(req.text) % 100) / 100), float(hashlib.sha256(req.text.encode()).digest()[0] / 255)]], "model": "deterministic-fallback-v1"}

@app.post("/v1/retrieve")
def retrieve(req: TextRequest, x_internal_secret: str | None = Header(default=None)):
    verify_internal(x_internal_secret)
    return {"matches": [], "message": "Knowledge vector index is not configured", "organization_id": req.organization_id}

@app.post("/v1/detect-duplicates")
def duplicates(req: TextRequest, x_internal_secret: str | None = Header(default=None)):
    verify_internal(x_internal_secret)
    return {"related_ticket_ids": [], "similarities": [], "organization_id": req.organization_id}

@app.post("/v1/process-document")
async def process_document(file_b64: str, filename: str, organization_id: str = "default", x_internal_secret: str | None = Header(default=None)):
    verify_internal(x_internal_secret)
    import base64
    raw = base64.b64decode(file_b64)
    suffix = os.path.splitext(filename)[1].lower()
    if suffix == ".pdf":
        doc = fitz.open(stream=raw, filetype="pdf")
        text = "\n".join(page.get_text() for page in doc)
    elif suffix in (".txt", ".md"):
        text = raw.decode("utf-8", errors="replace")
    else:
        raise HTTPException(status_code=400, detail="Unsupported document type")
    chunks = [text[i:i+1200] for i in range(0, len(text), 1000) if text[i:i+1200].strip()]
    return {"chunks": chunks, "content_hash": hashlib.sha256(raw).hexdigest(), "organization_id": organization_id}
