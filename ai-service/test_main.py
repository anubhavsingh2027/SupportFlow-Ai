from fastapi.testclient import TestClient
from main import app

client = TestClient(app)

def test_health():
    assert client.get("/health").status_code == 200

def test_classification():
    response = client.post("/v1/classify", json={"text": "The API returns server timeout and crashes"}, headers={"x-internal-secret": "development-internal-service-secret"})
    assert response.status_code == 200
    assert response.json()["category"] in {"Technical issue", "General support"}

def test_internal_auth_required():
    response = client.post("/v1/classify", json={"text": "My account is locked"})
    assert response.status_code == 401

def test_priority_override_rules():
    response = client.post("/v1/predict-priority", json={"text": "Unauthorized data breach outage", "sentiment": "negative", "urgency": "critical"}, headers={"x-internal-secret": "development-internal-service-secret"})
    assert response.json()["priority"] == "CRITICAL"
