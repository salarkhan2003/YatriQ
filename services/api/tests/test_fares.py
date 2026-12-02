"""Tests for APSRTC fare calculation engine and API endpoints."""

from __future__ import annotations

from yatriq_api.feeds.fares import calculate_fare, parse_service_type, service_badge_label


def test_parse_service_type_extracts_city_and_intercity_tiers() -> None:
    assert parse_service_type("City · City Ordinary · 20 trips/day") == ("city", "City Ordinary")
    assert parse_service_type("City · Metro Express · 10 trips/day") == ("city", "Metro Express")
    assert parse_service_type("City · Metro Luxury A/C · 5 trips/day") == (
        "city",
        "Metro Luxury A/C",
    )
    assert parse_service_type("Intercity · Pallevelugu · 12 trips/day") == (
        "intercity",
        "Pallevelugu",
    )
    assert parse_service_type("Intercity · Ultra Pallevelugu · 6 trips/day") == (
        "intercity",
        "Ultra Pallevelugu",
    )
    assert parse_service_type("Intercity · Express · 8 trips/day") == ("intercity", "Express")
    assert parse_service_type("Intercity · Super Luxury · 4 trips/day") == (
        "intercity",
        "Super Luxury",
    )
    assert parse_service_type("Intercity · Indra Ac · 2 trips/day") == ("intercity", "Indra AC")
    assert parse_service_type("Intercity · Green Saptagiri(2+2 Ac Ghat Ev) · 10 trips/day") == (
        "intercity",
        "Green Saptagiri AC EV",
    )
    assert parse_service_type("Intercity · Other · 2 trips/day") == ("intercity", "Other")
    assert parse_service_type(
        "Intercity · Other · 2 trips/day", headsign="Vijayawada Non-Stop Express"
    ) == ("intercity", "Non-Stop Express")
    assert service_badge_label("Intercity · Other · 2 trips/day") == "Intercity (Mixed)"
    assert service_badge_label("City · Other · 2 trips/day") == "City Bus"


def test_vijayawada_to_guntur_fares_match_real_apsrtc_ranges() -> None:
    # ~38 km corridor
    palle = calculate_fare(distance_m=38_000, route_desc="Intercity · Pallevelugu · 10 trips/day")
    exp = calculate_fare(distance_m=38_000, route_desc="Intercity · Express · 10 trips/day")
    super_lux = calculate_fare(
        distance_m=38_000, route_desc="Intercity · Super Luxury · 10 trips/day"
    )
    metro_ac = calculate_fare(
        distance_m=38_000, route_desc="City · Metro Luxury A/C · 10 trips/day"
    )

    assert palle is not None and 30 <= palle["amountInr"] <= 40
    assert palle["streeShaktiFree"] is True
    assert exp is not None and 45 <= exp["amountInr"] <= 55
    assert exp["streeShaktiFree"] is False
    assert super_lux is not None and 60 <= super_lux["amountInr"] <= 75
    assert metro_ac is not None and 75 <= metro_ac["amountInr"] <= 95


def test_long_distance_intercity_fares_match_real_apsrtc_ranges() -> None:
    # Vijayawada - Hyderabad (~275 km)
    super_lux = calculate_fare(
        distance_m=275_000, route_desc="Intercity · Super Luxury · 4 trips/day"
    )
    indra = calculate_fare(distance_m=275_000, route_desc="Intercity · Indra Ac · 4 trips/day")
    assert super_lux is not None and 380 <= super_lux["amountInr"] <= 440
    assert indra is not None and 500 <= indra["amountInr"] <= 560
    assert indra["isAc"] is True


def test_tirupati_tirumala_ghat_special_corridor() -> None:
    ghat_exp = calculate_fare(
        distance_m=22_000,
        route_desc="Intercity · Saptagiri Express · 50 trips/day",
        route_long_name="Tirupathi - Tirumala",
    )
    ghat_ev = calculate_fare(
        distance_m=22_000,
        route_desc="Intercity · Green Saptagiri(2+2 Ac Ghat Ev) · 20 trips/day",
        route_long_name="Tirupathi - Tirumala",
    )
    assert ghat_exp is not None and ghat_exp["amountInr"] == 90
    assert ghat_exp["basis"] == "special_corridor"
    assert ghat_ev is not None and ghat_ev["amountInr"] == 85
    assert ghat_ev["isAc"] is True


def test_city_stage_slabs_and_other_range() -> None:
    city_short = calculate_fare(distance_m=1_500, route_desc="City · City Ordinary · 20 trips/day")
    assert city_short is not None
    assert city_short["amountInr"] == 10
    assert city_short["basis"] == "stage_slab"
    assert city_short["streeShaktiFree"] is True

    other = calculate_fare(distance_m=100_000, route_desc="Intercity · Other · 2 trips/day")
    assert other is not None
    assert other["minInr"] < other["amountInr"] < other["maxInr"]

    assert calculate_fare(distance_m=0, route_desc="Intercity · Express") is None
