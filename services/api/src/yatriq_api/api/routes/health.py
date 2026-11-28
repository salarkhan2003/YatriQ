import asyncio
import logging
import time
from datetime import UTC, datetime

from fastapi import APIRouter, Response, status
from sqlalchemy import text

from yatriq_api.cache.redis import get_redis
from yatriq_api.core.config import get_settings
from yatriq_api.db.session import engine
from yatriq_api.schemas.health import (
    ComponentHealth,
    LivenessResponse,
    ReadinessChecks,
    ReadinessResponse,
)

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/health", tags=["health"])
settings = get_settings()


async def check_database() -> ComponentHealth:
    started = time.perf_counter()
    try:
        async with asyncio.timeout(settings.health_check_timeout_seconds):
            async with engine.connect() as connection:
                await connection.execute(text("SELECT 1"))
        elapsed = round((time.perf_counter() - started) * 1000, 2)
        return ComponentHealth(status="up", latency_ms=elapsed)
    except Exception as exc:
        logger.warning("Database readiness check failed: %s", type(exc).__name__)
        elapsed = round((time.perf_counter() - started) * 1000, 2)
        return ComponentHealth(
            status="down",
            latency_ms=elapsed,
            detail="Database connection failed",
        )


async def check_redis() -> ComponentHealth:
    started = time.perf_counter()
    try:
        async with asyncio.timeout(settings.health_check_timeout_seconds):
            await get_redis().ping()
        elapsed = round((time.perf_counter() - started) * 1000, 2)
        return ComponentHealth(status="up", latency_ms=elapsed)
    except Exception as exc:
        logger.warning("Redis readiness check failed: %s", type(exc).__name__)
        elapsed = round((time.perf_counter() - started) * 1000, 2)
        return ComponentHealth(
            status="down",
            latency_ms=elapsed,
            detail="Redis connection failed",
        )


@router.get("/live", response_model=LivenessResponse, summary="Process liveness")
async def liveness() -> LivenessResponse:
    return LivenessResponse(
        status="ok",
        service=settings.app_name,
        version=settings.app_version,
        timestamp=datetime.now(UTC),
    )


@router.get(
    "/ready",
    response_model=ReadinessResponse,
    responses={503: {"model": ReadinessResponse, "description": "A dependency is down"}},
    summary="Dependency readiness",
)
async def readiness(response: Response) -> ReadinessResponse:
    database, redis = await asyncio.gather(check_database(), check_redis())
    is_ready = database.status == "up" and redis.status == "up"
    response.status_code = status.HTTP_200_OK if is_ready else status.HTTP_503_SERVICE_UNAVAILABLE

    return ReadinessResponse(
        status="ready" if is_ready else "degraded",
        service=settings.app_name,
        version=settings.app_version,
        environment=settings.app_env,
        timestamp=datetime.now(UTC),
        checks=ReadinessChecks(database=database, redis=redis),
    )
