import datetime
import hashlib
import json
import os
from pathlib import Path

from sqlalchemy import (
    Column,
    Float,
    Integer,
    Interval,
    String,
    create_engine,
    inspect,
    text,
)
from sqlalchemy.orm import DeclarativeBase, sessionmaker

from .privacy import public_location_for


class Base(DeclarativeBase):
    pass


_WEATHER_INPUT_FIELDS = (
    "start_date_local",
    "elapsed_time",
    "moving_time",
    "summary_polyline",
)


PUBLIC_ACTIVITY_KEYS = [
    "run_id",
    "name",
    "distance",
    "moving_time",
    "elapsed_time",
    "workout_type",
    "start_date_local",
    "location_country",
    "summary_polyline",
    "weather_temperature",
    "average_heartrate",
    "average_speed",
    "elevation_gain",
]


def activity_date_fields(start_date_local):
    local_start = datetime.datetime.strptime(start_date_local, "%Y-%m-%d %H:%M:%S")
    # Derived from local wall-clock time for stable frontend sorting/grouping.
    # This is not intended to represent the activity's real UTC instant.
    return {
        "start_time_local_ms": int(
            local_start.replace(tzinfo=datetime.UTC).timestamp() * 1000
        ),
        "month_key": local_start.strftime("%Y-%m"),
        "year_key": local_start.strftime("%Y"),
    }


class Activity(Base):
    __tablename__ = "activities"

    run_id = Column(Integer, primary_key=True)
    name = Column(String)
    distance = Column(Float)
    moving_time = Column(Interval)
    elapsed_time = Column(Interval)
    type = Column(String)
    visibility = Column(String)
    workout_type = Column(Integer)
    start_date = Column(String)
    start_date_local = Column(String)
    location_country = Column(String)
    summary_polyline = Column(String)
    weather_temperature = Column(Float)
    weather_fingerprint = Column(String)
    average_heartrate = Column(Float)
    average_speed = Column(Float)
    elevation_gain = Column(Float)

    def to_dict(self):
        out = {}
        for key in PUBLIC_ACTIVITY_KEYS:
            attr = getattr(self, key)
            if key == "weather_temperature" and attr is None:
                continue
            if isinstance(attr, (datetime.timedelta, datetime.datetime)):
                out[key] = str(attr)
            else:
                out[key] = attr

        instant = datetime.datetime.fromisoformat(self.start_date)
        if instant.tzinfo is not None:
            out["start_time_utc_ms"] = int(instant.timestamp() * 1000)
        out.update(activity_date_fields(out["start_date_local"]))

        return out


def _model_value(value):
    return getattr(value, "root", value)


def _text_value(value):
    value = _model_value(value)
    return str(value) if value is not None else ""


def _duration_value(value):
    if value is None or isinstance(value, datetime.timedelta):
        return value
    return datetime.timedelta(seconds=float(value))


def _datetime_value(value, *, local=False):
    if isinstance(value, datetime.datetime):
        if local:
            return value.replace(tzinfo=None).strftime("%Y-%m-%d %H:%M:%S")
        return str(value)
    return str(value)


def strava_activity_type(run_activity):
    return _text_value(getattr(run_activity, "type", ""))


def _activity_fields(run_activity):
    map_data = getattr(run_activity, "map", None)
    average_heartrate = getattr(run_activity, "average_heartrate", None)
    workout_type = getattr(run_activity, "workout_type", None)

    current_elevation_gain = getattr(run_activity, "total_elevation_gain", None)
    if current_elevation_gain is None:
        current_elevation_gain = getattr(run_activity, "elevation_gain", None)

    return {
        "visibility": getattr(run_activity, "visibility", None),
        "name": run_activity.name,
        "distance": float(run_activity.distance),
        "moving_time": _duration_value(run_activity.moving_time),
        "elapsed_time": _duration_value(run_activity.elapsed_time),
        "type": strava_activity_type(run_activity),
        "workout_type": int(workout_type) if workout_type is not None else None,
        "start_date": _datetime_value(run_activity.start_date),
        "start_date_local": _datetime_value(
            run_activity.start_date_local,
            local=True,
        ),
        "average_heartrate": (
            float(average_heartrate) if average_heartrate is not None else None
        ),
        "average_speed": float(run_activity.average_speed),
        "elevation_gain": (
            float(current_elevation_gain) if current_elevation_gain is not None else 0.0
        ),
        "summary_polyline": (
            getattr(map_data, "summary_polyline", None) if map_data else ""
        )
        or "",
    }


def update_or_create_activity(
    session, run_activity, locations, refresh_locations=False
):
    created = False
    activity = session.query(Activity).filter_by(run_id=int(run_activity.id)).first()
    activity_fields = _activity_fields(run_activity)
    fingerprint = hashlib.sha256(
        json.dumps(
            [activity_fields[key] for key in _WEATHER_INPUT_FIELDS], default=str
        ).encode()
    ).hexdigest()
    activity_fields["weather_fingerprint"] = fingerprint

    if not activity:
        location_country = locations.resolve(run_activity)

        activity = Activity(
            run_id=run_activity.id,
            location_country=location_country,
            **activity_fields,
        )
        session.add(activity)
        created = True
    else:
        current_location = activity.location_country
        weather_inputs_changed = (
            activity.weather_fingerprint != fingerprint
            if activity.weather_fingerprint
            else any(
                getattr(activity, field_name) != activity_fields[field_name]
                for field_name in _WEATHER_INPUT_FIELDS
            )
        )
        if refresh_locations or not current_location or current_location == "China":
            location_country = locations.resolve(
                run_activity,
                current_location,
                force_refresh=refresh_locations,
            )
        else:
            location_country = current_location
        activity.location_country = location_country
        for field_name, field_value in activity_fields.items():
            setattr(activity, field_name, field_value)
        if weather_inputs_changed:
            activity.weather_temperature = None

    return created


def add_missing_columns(engine, model):
    inspector = inspect(engine)
    table_name = model.__tablename__
    columns = {col["name"] for col in inspector.get_columns(table_name)}
    missing_columns = []

    for column in model.__table__.columns:
        if column.name not in columns:
            missing_columns.append(column)
    if missing_columns:
        with engine.begin() as conn:
            for column in missing_columns:
                column_type = str(column.type)
                statement = (
                    f"ALTER TABLE {table_name} ADD COLUMN {column.name} {column_type}"
                )
                conn.execute(text(statement))


def init_db(db_path):
    if str(db_path) != ":memory:":
        Path(db_path).touch(mode=0o600, exist_ok=True)
        os.chmod(db_path, 0o600)
    engine = create_engine(
        f"sqlite:///{db_path}", connect_args={"check_same_thread": False}
    )
    Base.metadata.create_all(engine)

    # check missing columns
    add_missing_columns(engine, Activity)

    sm = sessionmaker(bind=engine)
    session = sm()
    # apply the changes
    session.commit()
    return session


def write_enrichment_cache(session, path):
    """Start a fresh SQLite file so even its free pages contain no raw tracks."""
    if path.exists():
        raise FileExistsError("Enrichment cache destination must be new")
    target = init_db(path)
    try:
        for row in session.query(Activity).filter(Activity.visibility == "everyone"):
            target.add(
                Activity(
                    run_id=row.run_id,
                    location_country=public_location_for(row.location_country),
                    weather_temperature=row.weather_temperature,
                    weather_fingerprint=row.weather_fingerprint,
                )
            )
        target.commit()
    finally:
        target.close()
