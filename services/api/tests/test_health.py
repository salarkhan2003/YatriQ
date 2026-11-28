from fastapi.testclient import TestClient

from yatriq_api.api.routes import health as health_routes
from yatriq_api.main import app
from yatriq_api.schemas.health import ComponentHealth

client = TestClient(app)


def test_liveness_does_not_require_backing_services() -> None:
    response = client.get("/health/live")

    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ok"
    assert body["service"] == "Yatriq API"
    assert body["version"] == "0.1.0"


def test_readiness_returns_ready_when_both_dependencies_are_up(monkeypatch) -> None:
    async def healthy() -> ComponentHealth:
        return ComponentHealth(status="up", latency_ms=1.0)

    monkeypatch.setattr(health_routes, "check_database", healthy)
    monkeypatch.setattr(health_routes, "check_redis", healthy)

    response = client.get("/health/ready")

    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ready"
    assert body["checks"]["database"]["status"] == "up"
    assert body["checks"]["redis"]["status"] == "up"


def test_readiness_returns_503_when_a_dependency_is_down(monkeypatch) -> None:
    async def healthy() -> ComponentHealth:
        return ComponentHealth(status="up", latency_ms=1.0)

    async def unavailable() -> ComponentHealth:
        return ComponentHealth(
            status="down",
            latency_ms=1.0,
            detail="Redis connection failed",
        )

    monkeypatch.setattr(health_routes, "check_database", healthy)
    monkeypatch.setattr(health_routes, "check_redis", unavailable)

    response = client.get("/health/ready")

    assert response.status_code == 503
    body = response.json()
    assert body["status"] == "degraded"
    assert body["checks"]["redis"]["status"] == "down"


def test_cors_allows_the_configured_web_origin() -> None:
    response = client.options(
        "/health/live",
        headers={
            "Origin": "http://localhost:5173",
            "Access-Control-Request-Method": "GET",
        },
    )

    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == "http://localhost:5173"
