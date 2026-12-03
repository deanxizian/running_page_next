import hashlib
import json
import shutil
import tempfile
from datetime import UTC, datetime
from pathlib import Path

from activity_rules import is_race_event


def split_public_activities(activities):
    """Separate lightweight activity metadata from route geometry."""
    activity_metadata = []
    activity_routes = {}
    event_routes = {}

    for activity in activities:
        metadata = dict(activity)
        summary_polyline = metadata.pop("summary_polyline", "") or ""
        activity_metadata.append(metadata)

        if not summary_polyline:
            continue

        route_key = str(metadata["run_id"])
        activity_routes[route_key] = summary_polyline
        if is_race_event(metadata):
            event_routes[route_key] = summary_polyline

    return activity_metadata, activity_routes, event_routes


def write_json(path, value):
    output_path = Path(path)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(
        json.dumps(value, ensure_ascii=True, separators=(",", ":")),
        encoding="utf-8",
    )


def publish_snapshot(directory, activities, previous=None):
    """Write and validate a complete generation before switching its manifest."""
    from validate_activities import validate_public_data

    metadata, routes, events = split_public_activities(activities)
    validate_public_data(metadata, routes, events)
    revision = hashlib.sha256(
        json.dumps([metadata, routes], sort_keys=True, separators=(",", ":")).encode()
    ).hexdigest()
    now = datetime.now(UTC).isoformat(timespec="seconds")
    previous = previous or {}
    checked = {
        "revision": revision,
        "checked_at": now,
        "changed_at": previous["changed_at"]
        if previous.get("revision") == revision
        else now,
    }
    directory = Path(directory)
    directory.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=directory) as staging:
        staging = Path(staging)
        generation = staging / revision
        by_year = {}
        for run in metadata:
            year_routes = by_year.setdefault(run["year_key"], {})
            key = str(run["run_id"])
            if key in routes:
                year_routes[key] = routes[key]
        for year, entries in by_year.items():
            write_json(generation / f"{year}.json", entries)
        write_json(generation / "events.json", events)
        write_json(staging / "activities.json", {**checked, "activities": metadata})
        write_json(staging / "status.json", checked)
        route_dir = directory / "routes"
        route_dir.mkdir(exist_ok=True)
        if not (route_dir / revision).exists():
            generation.rename(route_dir / revision)
        (staging / "activities.json").replace(directory / "activities.json")
        (staging / "status.json").replace(directory / "status.json")
        for old in route_dir.iterdir():
            if old.is_dir() and old.name != revision:
                shutil.rmtree(old)
    print(
        f"Validated {len(metadata)} public runs, {len(routes)} routes "
        f"and {len(events)} race routes"
    )
    return checked


def read_snapshot(directory):
    directory = Path(directory)
    manifest = json.loads((directory / "activities.json").read_text())
    route_dir = directory / "routes" / manifest["revision"]
    routes = {}
    for year in {run["year_key"] for run in manifest["activities"]}:
        shard = json.loads((route_dir / f"{year}.json").read_text())
        allowed = {
            str(run["run_id"])
            for run in manifest["activities"]
            if run["year_key"] == year
        }
        if shard.keys() - allowed:
            raise ValueError("route belongs to a different year")
        routes.update(shard)
    return (
        manifest["activities"],
        routes,
        json.loads((route_dir / "events.json").read_text()),
    )
