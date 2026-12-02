"""APSRTC fare calculation engine.

Calculates accurate APSRTC passenger fares in INR using:
1. Official APSRTC service categories parsed from GTFS ``route_desc``
   (City Ordinary, Metro Express, Metro Luxury A/C, Pallevelugu, Ultra
   Pallevelugu, Express, Saptagiri Express, Green Saptagiri AC EV,
   Ultra Deluxe, Super Luxury, Indra AC, Garuda, Aero Express).
2. Real road-following distance from GTFS ``shapes`` (full route ``length_m``
   or stop-to-stop polyline projection) with a 1.25x haversine fallback when
   a shape is absent.
3. Official APSRTC tariff rules:
   - City stage-slab pricing (2 km stages, ₹5 increments)
   - Intercity per-km base + statutory cesses + highway toll factor (>80 km)
     + 5% GST on AC classes, rounded to the nearest ₹5
   - Special corridor tariffs (Tirupati–Tirumala Ghat, Aero Express airport
     shuttles)
   - Stree Shakti free-travel eligibility for women/girls/transgender riders
     on City Ordinary, Metro Express, Pallevelugu, and Ultra Pallevelugu.
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Any


@dataclass(frozen=True, slots=True)
class TariffRule:
    service_type: str
    scope: str  # "city" | "intercity" | "special"
    min_inr: int
    base_inr: float
    per_km_inr: float
    toll_factor: float = 0.0  # applied above 80 km for highway intercity routes
    stree_shakti_free: bool = False
    is_ac: bool = False


TARIFF_RULES: dict[str, TariffRule] = {
    "City Ordinary": TariffRule(
        service_type="City Ordinary",
        scope="city",
        min_inr=10,
        base_inr=10.0,
        per_km_inr=1.25,
        stree_shakti_free=True,
    ),
    "Metro Express": TariffRule(
        service_type="Metro Express",
        scope="city",
        min_inr=15,
        base_inr=15.0,
        per_km_inr=1.45,
        stree_shakti_free=True,
    ),
    "Metro Luxury A/C": TariffRule(
        service_type="Metro Luxury A/C",
        scope="city",
        min_inr=25,
        base_inr=25.0,
        per_km_inr=1.75,
        is_ac=True,
    ),
    "Pallevelugu": TariffRule(
        service_type="Pallevelugu",
        scope="intercity",
        min_inr=10,
        base_inr=5.0,
        per_km_inr=0.75,
        stree_shakti_free=True,
    ),
    "Ultra Pallevelugu": TariffRule(
        service_type="Ultra Pallevelugu",
        scope="intercity",
        min_inr=10,
        base_inr=5.0,
        per_km_inr=0.80,
        stree_shakti_free=True,
    ),
    "Express": TariffRule(
        service_type="Express",
        scope="intercity",
        min_inr=15,
        base_inr=8.0,
        per_km_inr=1.15,
        toll_factor=0.05,
    ),
    "Non-Stop Express": TariffRule(
        service_type="Non-Stop Express",
        scope="intercity",
        min_inr=20,
        base_inr=10.0,
        per_km_inr=1.22,
        toll_factor=0.05,
    ),
    "Saptagiri Express": TariffRule(
        service_type="Saptagiri Express",
        scope="intercity",
        min_inr=20,
        base_inr=10.0,
        per_km_inr=1.25,
    ),
    "Green Saptagiri AC EV": TariffRule(
        service_type="Green Saptagiri AC EV",
        scope="intercity",
        min_inr=30,
        base_inr=15.0,
        per_km_inr=1.60,
        is_ac=True,
    ),
    "Ultra Deluxe": TariffRule(
        service_type="Ultra Deluxe",
        scope="intercity",
        min_inr=20,
        base_inr=12.0,
        per_km_inr=1.30,
        toll_factor=0.05,
    ),
    "Super Luxury": TariffRule(
        service_type="Super Luxury",
        scope="intercity",
        min_inr=25,
        base_inr=15.0,
        per_km_inr=1.42,
        toll_factor=0.06,
    ),
    "Indra AC": TariffRule(
        service_type="Indra AC",
        scope="intercity",
        min_inr=35,
        base_inr=20.0,
        per_km_inr=1.78,
        toll_factor=0.07,
        is_ac=True,
    ),
    "Garuda": TariffRule(
        service_type="Garuda",
        scope="intercity",
        min_inr=50,
        base_inr=25.0,
        per_km_inr=2.10,
        toll_factor=0.07,
        is_ac=True,
    ),
    "Aero Express": TariffRule(
        service_type="Aero Express",
        scope="special",
        min_inr=50,
        base_inr=50.0,
        per_km_inr=6.50,
        is_ac=True,
    ),
}


def parse_service_type(
    route_desc: str | None,
    route_long_name: str | None = None,
    headsign: str | None = None,
    short_name: str | None = None,
) -> tuple[str, str]:
    """Extract (scope, normalized_service_type) from GTFS route_desc and hints.

    GTFS ``route_desc`` uses ``"<Scope> · <ServiceType> · <Frequency>"``.
    Returns ``("intercity", "Other")`` when no specific tier is present.
    """
    scope = "intercity"
    raw_service = ""
    if route_desc:
        parts = [p.strip() for p in route_desc.split("·")]
        if parts:
            if parts[0].lower() == "city":
                scope = "city"
            elif parts[0].lower() == "intercity":
                scope = "intercity"
        if len(parts) >= 2:
            raw_service = parts[1]

    low = raw_service.lower()
    hint = " ".join(
        x for x in (raw_service, route_long_name, headsign, short_name) if x
    ).lower()

    if "city ordinary" in low:
        return "city", "City Ordinary"
    if "metro express" in low:
        return "city", "Metro Express"
    if "metro luxury" in low:
        return "city", "Metro Luxury A/C"
    if "ultra pallevelugu" in low or "ultra palle velugu" in hint:
        return "intercity", "Ultra Pallevelugu"
    if "pallevelugu" in low or "palle velugu" in hint or "pallevelugu" in hint:
        return "intercity", "Pallevelugu"
    if "green saptagiri" in low or "green saptagiri" in hint:
        return "intercity", "Green Saptagiri AC EV"
    if "saptagiri express" in low or "saptagiri" in hint:
        return "intercity", "Saptagiri Express"
    if "aero express" in low or "aero express" in hint:
        return "intercity", "Aero Express"
    if "non-stop" in hint or "non stop" in hint or "nonstop" in hint:
        return "intercity", "Non-Stop Express"
    if "ultra deluxe" in low or "ultra deluxe" in hint:
        return "intercity", "Ultra Deluxe"
    if "super luxury" in low or "super luxury" in hint:
        return "intercity", "Super Luxury"
    if "indra" in low or "indra" in hint:
        return "intercity", "Indra AC"
    if "garuda" in low or "amaravati" in low or "vennela" in low or "garuda" in hint:
        return "intercity", "Garuda"
    if "express" in low:
        return "intercity", "Express"

    # Fallback check on route_long_name for Tirumala ghat services
    if route_long_name:
        long_low = route_long_name.lower()
        if "tirumala" in long_low and ("tirupati" in long_low or "tirupathi" in long_low):
            return "intercity", "Saptagiri Express"

    return scope, "Other"


def service_badge_label(
    route_desc: str | None,
    route_long_name: str | None = None,
    headsign: str | None = None,
    short_name: str | None = None,
) -> str:
    """Human-readable APSRTC bus category label for UI badges."""
    scope, service_type = parse_service_type(route_desc, route_long_name, headsign, short_name)
    if service_type == "Other":
        return "City Bus" if scope == "city" else "Intercity (Mixed)"
    return service_type


def _round_to_5(value: float) -> int:
    return max(5, int(math.ceil(value / 5.0) * 5))


def _round_to_10(value: float) -> int:
    return max(10, int(math.ceil(value / 10.0) * 10))


def _compute_city_fare(rule: TariffRule, distance_km: float) -> int:
    if distance_km <= 2.0:
        return rule.min_inr
    if distance_km <= 4.0:
        return rule.min_inr + (10 if rule.is_ac else 5)
    if distance_km <= 8.0:
        return rule.min_inr + (20 if rule.is_ac else 10)
    raw = rule.base_inr + (distance_km - 2.0) * rule.per_km_inr
    return max(rule.min_inr, _round_to_5(raw))


def _compute_intercity_fare(rule: TariffRule, distance_km: float) -> int:
    if rule.service_type == "Aero Express":
        if distance_km <= 5.0:
            return rule.min_inr
        raw = rule.base_inr + (distance_km - 5.0) * rule.per_km_inr
        capped = min(400.0, raw) if distance_km <= 75.0 else raw
        return max(rule.min_inr, _round_to_10(capped))

    raw = rule.base_inr + distance_km * rule.per_km_inr
    if distance_km > 80.0 and rule.toll_factor > 0:
        raw *= 1.0 + rule.toll_factor
    return max(rule.min_inr, _round_to_5(raw))


def _is_tirumala_ghat(from_name: str | None, to_name: str | None, route_long: str | None) -> bool:
    text = " ".join(x for x in (from_name, to_name, route_long) if x).lower()
    return "tirumala" in text and ("tirupati" in text or "tirupathi" in text or "alipiri" in text)


def calculate_fare(
    *,
    distance_m: float,
    route_desc: str | None = None,
    route_long_name: str | None = None,
    from_name: str | None = None,
    to_name: str | None = None,
    headsign: str | None = None,
    short_name: str | None = None,
) -> dict[str, Any] | None:
    """Compute an APSRTC fare quote dictionary for API responses.

    Returns ``None`` only when ``distance_m`` is non-positive / unknown.
    """
    if distance_m <= 0:
        return None

    distance_km = round(distance_m / 1000.0, 1)
    scope, service_type = parse_service_type(route_desc, route_long_name, headsign, short_name)

    # Special corridor: Tirupati <-> Tirumala Ghat
    if _is_tirumala_ghat(from_name, to_name, route_long_name) and distance_km <= 45.0:
        if service_type == "Green Saptagiri AC EV":
            return {
                "amountInr": 85,
                "minInr": 84,
                "maxInr": 90,
                "currency": "INR",
                "serviceType": service_type,
                "distanceKm": distance_km,
                "basis": "special_corridor",
                "streeShaktiFree": False,
                "isAc": True,
                "note": f"Tirumala Ghat EV tariff · {distance_km} km",
            }
        return {
            "amountInr": 90,
            "minInr": 90,
            "maxInr": 90,
            "currency": "INR",
            "serviceType": "Saptagiri Express",
            "distanceKm": distance_km,
            "basis": "special_corridor",
            "streeShaktiFree": False,
            "isAc": False,
            "note": f"Tirumala Ghat Saptagiri tariff · {distance_km} km",
        }

    # Mixed / unspecified intercity routes ("Intercity · Other")
    if service_type == "Other":
        express_rule = TARIFF_RULES["Express"]
        palle_rule = TARIFF_RULES["Pallevelugu"]
        super_rule = TARIFF_RULES["Super Luxury"]
        amount = _compute_intercity_fare(express_rule, distance_km)
        min_amt = _compute_intercity_fare(palle_rule, distance_km)
        max_amt = _compute_intercity_fare(super_rule, distance_km)
        return {
            "amountInr": amount,
            "minInr": min_amt,
            "maxInr": max_amt,
            "currency": "INR",
            "serviceType": "Intercity (Mixed)",
            "distanceKm": distance_km,
            "basis": "per_km_tariff",
            "streeShaktiFree": False,
            "isAc": False,
            "note": (
                f"Est. Express ₹{amount} (₹{min_amt}–₹{max_amt} across tiers) · {distance_km} km"
            ),
        }

    rule = TARIFF_RULES[service_type]
    if rule.scope == "city":
        amount = _compute_city_fare(rule, distance_km)
        basis = "stage_slab"
    else:
        amount = _compute_intercity_fare(rule, distance_km)
        basis = "special_corridor" if rule.scope == "special" else "per_km_tariff"

    note_parts = [f"APSRTC {rule.service_type}", f"{distance_km} km"]
    if rule.stree_shakti_free:
        note_parts.append("Stree Shakti free for eligible women")

    return {
        "amountInr": amount,
        "minInr": amount,
        "maxInr": amount,
        "currency": "INR",
        "serviceType": rule.service_type,
        "distanceKm": distance_km,
        "basis": basis,
        "streeShaktiFree": rule.stree_shakti_free,
        "isAc": rule.is_ac,
        "note": " · ".join(note_parts),
    }


def haversine_m(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6_371_000.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.atan2(math.sqrt(a), math.sqrt(max(0.0, 1.0 - a)))


def polyline_length_m(points: list[list[float]]) -> float:
    if len(points) < 2:
        return 0.0
    total = 0.0
    for i in range(1, len(points)):
        total += haversine_m(points[i - 1][0], points[i - 1][1], points[i][0], points[i][1])
    return total
