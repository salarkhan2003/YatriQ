"""Feed status and data-freshness reporting."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter

from yatriq_api.state import freshness_payload

router = APIRouter(prefix="/feeds", tags=["feeds"])


@router.get("/status")
async def feed_status() -> dict[str, Any]:
    from yatriq_api.state import state as box

    if box is None:
        return {"status": "initialising"}
    return freshness_payload(box)
