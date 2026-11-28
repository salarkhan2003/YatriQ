from fastapi.testclient import TestClient

from yatriq_api.main import app

client = TestClient(app)


def test_service_metadata_is_versioned() -> None:
    response = client.get("/api/v1/meta")

    assert response.status_code == 200
    body = response.json()
    assert body["name"] == "Yatriq API"
    assert body["lifecycle"] == "scaffold"
    assert body["docs_url"] == "/docs"


def test_openapi_schema_includes_health_and_meta() -> None:
    response = client.get("/openapi.json")

    assert response.status_code == 200
    paths = response.json()["paths"]
    assert "/health/live" in paths
    assert "/health/ready" in paths
    assert "/api/v1/meta" in paths
