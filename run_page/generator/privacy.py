import logging
import math
import os

import polyline as polyline_codec

logger = logging.getLogger(__name__)


def _nonnegative_float_env(name, default):
    raw_value = os.getenv(name, str(default))
    try:
        value = float(raw_value)
        if not math.isfinite(value):
            raise ValueError
        return max(0.0, value)
    except ValueError:
        logger.warning(
            "%s=%r is invalid; using %.1f",
            name,
            raw_value,
            default,
        )
        return float(default)


# Hide this much route length from both ends of every public polyline.
# The raw Strava polyline remains unchanged in the local SQLite cache.
IGNORE_START_END_RANGE = _nonnegative_float_env("IGNORE_START_END_RANGE", 10)

_CHINESE_MUNICIPALITIES = frozenset(
    {
        "北京市",
        "上海市",
        "天津市",
        "重庆市",
        "香港特别行政区",
        "澳门特别行政区",
    }
)
_CHINESE_PROVINCE_SUFFIXES = ("省", "自治区")
_CHINESE_CITY_SUFFIXES = ("市", "自治州", "盟", "地区")
_CHINESE_DISTRICT_SUFFIXES = ("区", "县")


def _haversine(lat1, lon1, lat2, lon2):
    """Return distance in metres between two WGS-84 points."""
    earth_radius_m = 6_371_000
    rlat1, rlat2 = math.radians(lat1), math.radians(lat2)
    dlat = math.radians(lat2 - lat1)
    dlon = math.radians(lon2 - lon1)
    a = (
        math.sin(dlat / 2) ** 2
        + math.cos(rlat1) * math.cos(rlat2) * math.sin(dlon / 2) ** 2
    )
    a = min(1.0, max(0.0, a))
    return earth_radius_m * 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def _interpolate(start, end, fraction):
    return (
        start[0] + (end[0] - start[0]) * fraction,
        start[1] + (end[1] - start[1]) * fraction,
    )


def _coordinate_at_distance(coords, cumulative_distances, target_distance):
    if target_distance <= 0:
        return coords[0]

    for index in range(1, len(coords)):
        if cumulative_distances[index] < target_distance:
            continue

        segment_start_distance = cumulative_distances[index - 1]
        segment_distance = cumulative_distances[index] - segment_start_distance
        if segment_distance <= 0:
            continue

        fraction = (target_distance - segment_start_distance) / segment_distance
        return _interpolate(coords[index - 1], coords[index], fraction)

    return coords[-1]


def _trim_route_coordinates(coords, trim_m):
    """Trim cumulative route length from the beginning and end only."""
    if len(coords) < 2 or trim_m <= 0:
        return list(coords)

    cumulative_distances = [0.0]
    for start, end in zip(coords, coords[1:], strict=False):
        cumulative_distances.append(cumulative_distances[-1] + _haversine(*start, *end))

    route_length_m = cumulative_distances[-1]
    if route_length_m <= trim_m * 2:
        return []

    keep_start_m = trim_m
    keep_end_m = route_length_m - trim_m
    trimmed = [_coordinate_at_distance(coords, cumulative_distances, keep_start_m)]

    for coordinate, distance_m in zip(
        coords[1:-1], cumulative_distances[1:-1], strict=False
    ):
        if keep_start_m < distance_m < keep_end_m:
            trimmed.append(coordinate)

    trimmed.append(_coordinate_at_distance(coords, cumulative_distances, keep_end_m))

    return [
        coordinate
        for index, coordinate in enumerate(trimmed)
        if index == 0 or coordinate != trimmed[index - 1]
    ]


def trim_route_for_public(polyline_value, trim_m=IGNORE_START_END_RANGE):
    """Hide route length from both ends without removing later loop sections."""
    if not polyline_value or trim_m <= 0:
        return polyline_value or ""

    try:
        coords = polyline_codec.decode(polyline_value)
    except Exception:
        logger.warning("Dropped an invalid activity polyline during public export")
        return ""

    trimmed = _trim_route_coordinates(coords, trim_m)
    return polyline_codec.encode(trimmed) if len(trimmed) >= 2 else ""


def public_location_for(location):
    """Keep administrative location only; drop streets, POIs, and postcodes."""
    if not location:
        return ""

    parts = [part.strip() for part in str(location).split(",") if part.strip()]
    if not parts:
        return ""

    if "中国" in parts:
        municipality = next(
            (part for part in reversed(parts) if part in _CHINESE_MUNICIPALITIES),
            "",
        )
        if municipality:
            district = next(
                (
                    part
                    for part in reversed(parts)
                    if part != municipality
                    and part.endswith(_CHINESE_DISTRICT_SUFFIXES)
                ),
                "",
            )
            return ", ".join(part for part in (district, municipality, "中国") if part)

        province = next(
            (
                part
                for part in reversed(parts)
                if part.endswith(_CHINESE_PROVINCE_SUFFIXES)
            ),
            "",
        )
        city = next(
            (
                part
                for part in reversed(parts)
                if part != province and part.endswith(_CHINESE_CITY_SUFFIXES)
            ),
            "",
        )
        return ", ".join(part for part in (city, province, "中国") if part)

    coarse_parts = [
        part
        for part in parts
        if not any(character.isdigit() for character in part)
        and "latitude" not in part.lower()
        and "longitude" not in part.lower()
    ]
    return ", ".join(coarse_parts[-2:])


def sanitize_activity_for_public(activity):
    sanitized = dict(activity)
    sanitized["location_country"] = public_location_for(
        sanitized.get("location_country")
    )
    sanitized["summary_polyline"] = trim_route_for_public(
        sanitized.get("summary_polyline")
    )
    return sanitized
