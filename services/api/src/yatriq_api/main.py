import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

import uvicorn
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from yatriq_api.api.router import api_router
from yatriq_api.api.routes import health
from yatriq_api.cache.redis import close_redis
from yatriq_api.core.config import get_settings
from yatriq_api.core.logging import configure_logging
from yatriq_api.db.session import dispose_database
from yatriq_api.state import init_transit, shutdown_transit

settings = get_settings()
logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    configure_logging(settings.log_level)
    logger.info(
        "Starting %s v%s in %s mode",
        settings.app_name,
        settings.app_version,
        settings.app_env,
    )
    transit_box = None
    try:
        # Real-time APSRTC open-data pipeline (downloads/loads GTFS, starts the
        # upstream poller). Failures are surfaced via /api/v1/feeds/status.
        transit_box = await init_transit(settings)
    except Exception:
        logger.exception("Transit pipeline initialisation failed")
    try:
        yield
    finally:
        if transit_box is not None:
            await shutdown_transit(transit_box)
        await close_redis()
        await dispose_database()
        logger.info("Stopped %s", settings.app_name)


def create_app() -> FastAPI:
    application = FastAPI(
        title=settings.app_name,
        version=settings.app_version,
        description=(
            "Yatriq transit intelligence API. Static APSRTC GTFS and GTFS-Realtime "
            "feeds are served from the ingest pipeline; see /api/v1/feeds/status "
            "for freshness, source and licence information."
        ),
        lifespan=lifespan,
    )

    application.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=False,
        allow_methods=["GET", "OPTIONS"],
        allow_headers=["*"],
        max_age=600,
    )

    application.include_router(health.router)
    application.include_router(api_router, prefix="/api/v1")

    @application.get("/", include_in_schema=False)
    async def root() -> dict[str, str]:
        return {
            "service": settings.app_name,
            "version": settings.app_version,
            "docs": "/docs",
            "health": "/health/live",
        }

    return application


app = create_app()


def run() -> None:
    uvicorn.run(
        "yatriq_api.main:app",
        host=settings.api_host,
        port=settings.api_port,
        reload=False,
    )
