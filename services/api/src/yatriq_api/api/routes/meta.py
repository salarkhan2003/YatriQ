from typing import Literal

from fastapi import APIRouter
from pydantic import BaseModel

from yatriq_api.core.config import get_settings

router = APIRouter(tags=["meta"])
settings = get_settings()


class ServiceMeta(BaseModel):
    name: str
    version: str
    environment: str
    lifecycle: Literal["scaffold"]
    docs_url: str


@router.get("/meta", response_model=ServiceMeta, summary="Service metadata")
async def service_meta() -> ServiceMeta:
    return ServiceMeta(
        name=settings.app_name,
        version=settings.app_version,
        environment=settings.app_env,
        lifecycle="scaffold",
        docs_url="/docs",
    )
