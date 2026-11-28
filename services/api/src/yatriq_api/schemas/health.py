from datetime import datetime
from typing import Literal

from pydantic import BaseModel


class ComponentHealth(BaseModel):
    status: Literal["up", "down"]
    latency_ms: float | None = None
    detail: str | None = None


class ReadinessChecks(BaseModel):
    database: ComponentHealth
    redis: ComponentHealth


class LivenessResponse(BaseModel):
    status: Literal["ok"]
    service: str
    version: str
    timestamp: datetime


class ReadinessResponse(BaseModel):
    status: Literal["ready", "degraded"]
    service: str
    version: str
    environment: str
    timestamp: datetime
    checks: ReadinessChecks
