"""Transit data API endpoints backed by the real APSRTC open-data pipeline."""

from __future__ import annotations

import logging
from typing import Any

from fastapi import APIRouter, HTTPException, Query

from yatriq_api.feeds import live as live_service
from yatriq_api.feeds.fares import (
    calculate_fare,
    haversine_m,
    polyline_length_m,
    service_badge_label,
)
from yatriq_api.feeds.live import NO_ALERTS_NOTICE
from yatriq_api.state import freshness_payload
from yatriq_api.store.transit import project_onto_polyline

logger = logging.getLogger(__name__)
router = APIRouter()


def _require_state() -> Any:
    from yatriq_api.state import state as current

    if current is None:
        raise HTTPException(status_code=503, detail="Transit pipeline still initialising")
    return current


@router.get("/routes")
async def list_routes(
    search: str | None = Query(default=None, max_length=80),
    limit: int = Query(default=50, ge=1, le=10000),
    offset: int = Query(default=0, ge=0),
) -> dict[str, Any]:
    box = _require_state()
    routes = await box.repo.list_routes(search=search, limit=limit, offset=offset)
    enriched = [
        {
            **r,
            "serviceType": service_badge_label(r.get("route_desc"), r.get("long_name")),
        }
        for r in routes
    ]
    return {"routes": enriched, "count": len(enriched)}


@router.get("/routes/{route_id}")
async def route_detail(route_id: str) -> dict[str, Any]:
    box = _require_state()
    route = await box.repo.get_route(route_id)
    if route is None:
        raise HTTPException(status_code=404, detail="Route not found")
    stops = await box.repo.route_stops(route_id)
    shape = await box.repo.route_shape(route_id)
    vehicles = await live_service.vehicle_payload(box.live, route_id=route_id, limit=100)
    dist_m = await box.repo.route_length_m(route_id)
    if dist_m <= 0 and shape:
        dist_m = polyline_length_m(shape)
    if dist_m <= 0 and len(stops) >= 2:
        dist_m = (
            haversine_m(stops[0]["lat"], stops[0]["lon"], stops[-1]["lat"], stops[-1]["lon"]) * 1.25
        )
    fare = calculate_fare(
        distance_m=dist_m,
        route_desc=route.get("route_desc"),
        route_long_name=route.get("long_name"),
        from_name=stops[0]["name"] if stops else None,
        to_name=stops[-1]["name"] if stops else None,
    )
    return {
        "route": {
            **route,
            "desc": route.get("route_desc"),
            "serviceType": service_badge_label(route.get("route_desc"), route.get("long_name")),
        },
        "fare": fare,
        "stops": [
            {
                "id": s["stop_id"],
                "name": s["name"],
                "sequence": s["stop_sequence"],
                "scheduled": s["arrival_raw"],
                "latitude": s["lat"],
                "longitude": s["lon"],
            }
            for s in stops
        ],
        "shape": shape,
        "vehicles": vehicles,
    }


@router.get("/stops")
async def list_stops(
    search: str | None = Query(default=None, max_length=80),
    limit: int = Query(default=50, ge=1, le=200),
) -> dict[str, Any]:
    box = _require_state()
    if search:
        result = await box.repo.search(search, limit=limit)
        return {"stops": result["stops"], "count": len(result["stops"])}
    stops = await box.repo.stops_list()
    return {"stops": stops[:limit], "count": min(limit, len(stops))}


@router.get("/stops/nearby")
async def nearby_stops(
    lat: float = Query(ge=-90, le=90),
    lon: float = Query(ge=-180, le=180),
    limit: int = Query(default=6, ge=1, le=120),
) -> dict[str, Any]:
    box = _require_state()
    stops = await box.repo.nearby_stops(lat, lon, limit=limit)
    return {
        "stops": [
            {
                "id": s["stop_id"],
                "name": s["name"],
                "code": s.get("code"),
                "latitude": s["lat"],
                "longitude": s["lon"],
                "distanceM": s.get("distance_m"),
                "category": s.get("category", "stop"),
            }
            for s in stops
        ]
    }


@router.get("/stops/{stop_id}")
async def stop_detail(stop_id: str) -> dict[str, Any]:
    box = _require_state()
    stop = await box.repo.get_stop(stop_id)
    if stop is None:
        raise HTTPException(status_code=404, detail="Stop not found")
    return {
        "stop": {
            "id": stop["stop_id"],
            "name": stop["name"],
            "code": stop.get("code"),
            "latitude": stop["lat"],
            "longitude": stop["lon"],
        }
    }


@router.get("/stops/{stop_id}/arrivals")
async def stop_arrivals(
    stop_id: str, limit: int = Query(default=10, ge=1, le=30)
) -> dict[str, Any]:
    box = _require_state()
    result = await live_service.stop_arrivals(box.live, stop_id, limit=limit)
    if result is None:
        raise HTTPException(status_code=404, detail="Stop not found")
    result["freshness"] = freshness_payload(box)["realtime"]
    return result


@router.get("/journey")
async def journey(
    from_: str = Query(alias="from", min_length=1, max_length=64),
    to: str = Query(min_length=1, max_length=64),
    limit: int = Query(default=60, ge=1, le=120),
) -> dict[str, Any]:
    """Trip options between two stops: live, upcoming today, tomorrow, and recent departed."""
    box = _require_state()
    return await live_service.journey_search(box.live, from_, to, limit)


@router.get("/vehicles")
async def vehicles(
    routeId: str | None = Query(default=None, max_length=128),
    limit: int = Query(default=1000, ge=1, le=3000),
) -> dict[str, Any]:
    box = _require_state()
    payload = await live_service.vehicle_payload(box.live, route_id=routeId, limit=limit)
    return {"vehicles": payload, "count": len(payload)}


@router.get("/vehicles/{vehicle_id}")
async def vehicle_detail(vehicle_id: str) -> dict[str, Any]:
    box = _require_state()
    detail = await live_service.vehicle_detail(box.live, vehicle_id)
    if detail is None:
        raise HTTPException(status_code=404, detail="Vehicle not present in the latest feed")
    detail["freshness"] = freshness_payload(box)["realtime"]
    return detail


@router.get("/search")
async def search(
    q: str = Query(min_length=1, max_length=80),
    limit: int = Query(default=25, ge=1, le=50),
) -> dict[str, Any]:
    box = _require_state()
    result = await box.repo.search(q, limit=limit)
    return {
        "routes": [
            {
                "id": r["route_id"],
                "shortName": r["short_name"],
                "longName": r["long_name"],
                "desc": r.get("route_desc"),
                "serviceType": service_badge_label(r.get("route_desc"), r.get("long_name")),
            }
            for r in result["routes"]
        ],
        "stops": [
            {
                "id": s["stop_id"],
                "name": s["name"],
                "code": s.get("code"),
                "latitude": s["lat"],
                "longitude": s["lon"],
                "category": s.get("category", "stop"),
            }
            for s in result["stops"]
        ],
    }


@router.get("/fares")
async def route_fare(
    routeId: str = Query(min_length=1, max_length=128),
    fromStopId: str | None = Query(default=None, max_length=64),
    toStopId: str | None = Query(default=None, max_length=64),
) -> dict[str, Any]:
    """Calculate the APSRTC fare for a route or a stop-to-stop segment along it."""
    box = _require_state()
    route = await box.repo.get_route(routeId)
    if route is None:
        raise HTTPException(status_code=404, detail="Route not found")

    from_name: str | None = None
    to_name: str | None = None
    dist_m = 0.0

    if fromStopId and toStopId:
        from_stop = await box.repo.get_stop(fromStopId)
        to_stop = await box.repo.get_stop(toStopId)
        if from_stop is None or to_stop is None:
            raise HTTPException(status_code=404, detail="Stop not found")
        from_name = from_stop["name"]
        to_name = to_stop["name"]
        shape = await box.repo.route_shape(routeId)
        if shape and len(shape) >= 2:
            total_len = polyline_length_m(shape)
            f_from, _ = project_onto_polyline(shape, from_stop["lat"], from_stop["lon"])
            f_to, _ = project_onto_polyline(shape, to_stop["lat"], to_stop["lon"])
            if f_to > f_from and total_len > 0:
                dist_m = max(500.0, total_len * (f_to - f_from))
        if dist_m <= 0:
            dist_m = (
                haversine_m(
                    from_stop["lat"], from_stop["lon"], to_stop["lat"], to_stop["lon"]
                )
                * 1.25
            )
    else:
        dist_m = await box.repo.route_length_m(routeId)
        if dist_m <= 0:
            shape = await box.repo.route_shape(routeId)
            if shape:
                dist_m = polyline_length_m(shape)

    fare = calculate_fare(
        distance_m=dist_m,
        route_desc=route.get("route_desc"),
        route_long_name=route.get("long_name"),
        from_name=from_name,
        to_name=to_name,
    )
    return {"routeId": routeId, "fare": fare}


@router.get("/alerts")
async def service_alerts() -> dict[str, Any]:
    """The upstream provider publishes no GTFS-RT Alerts feed. Report that
    honestly instead of inventing alerts."""
    box = _require_state()
    return {
        "alerts": [],
        "available": False,
        "notice": NO_ALERTS_NOTICE,
        "source": freshness_payload(box)["source"],
    }
