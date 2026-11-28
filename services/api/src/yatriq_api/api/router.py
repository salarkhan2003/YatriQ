from fastapi import APIRouter

from yatriq_api.api.routes import feeds, meta, transit

api_router = APIRouter()
api_router.include_router(meta.router)
api_router.include_router(transit.router)
api_router.include_router(feeds.router)
