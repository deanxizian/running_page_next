import datetime
import logging

import stravalib
from activity_rules import is_race_event
from race_weather import temperature_for_activity

from .db import Activity, init_db, strava_activity_type, update_or_create_activity
from .location import LocationResolver
from .privacy import sanitize_activity_for_public

logger = logging.getLogger(__name__)


def is_public_run(activity):
    return (
        strava_activity_type(activity) == "Run"
        and getattr(activity, "visibility", None) == "everyone"
        and getattr(activity, "private", None) is not True
    )


class Generator:
    def __init__(self, db_path):
        self.client = None
        self.locations = LocationResolver()
        self.session = init_db(db_path)

        self.client_id = ""
        self.client_secret = ""
        self.refresh_token = ""

    def set_strava_config(self, client_id, client_secret, refresh_token):
        self.client_id = client_id
        self.client_secret = client_secret
        self.refresh_token = refresh_token
        self.client = stravalib.Client()

    def check_access(self):
        if self.client is None:
            raise RuntimeError("Strava client is not configured")

        response = self.client.refresh_access_token(
            client_id=int(self.client_id),
            client_secret=self.client_secret,
            refresh_token=self.refresh_token,
        )
        self.access_token = response["access_token"]
        self.refresh_token = response["refresh_token"]
        self.client.access_token = response["access_token"]
        logger.info("Strava access token refreshed")
        return self.refresh_token

    def _reconcile_activities(self, seen_activity_ids):
        query = self.session.query(Activity)
        stale_activities = [
            activity
            for activity in query
            if int(activity.run_id) not in seen_activity_ids
        ]
        for activity in stale_activities:
            self.session.delete(activity)

        if stale_activities:
            logger.info(
                "Removed %s activities missing from the completed full sync",
                len(stale_activities),
            )

    def enrich_race_weather(self):
        """Cache Open-Meteo temperatures for races that do not have one yet."""
        updated_count = 0
        cleared_count = 0

        for activity in self.session.query(Activity):
            if not is_race_event(activity):
                if activity.weather_temperature is not None:
                    activity.weather_temperature = None
                    cleared_count += 1
                continue

            if activity.weather_temperature is not None:
                continue

            temperature = temperature_for_activity(activity)
            if temperature is None:
                continue

            activity.weather_temperature = temperature
            updated_count += 1

        self.session.commit()
        logger.info(
            "Race weather cache: %s added, %s non-race values removed",
            updated_count,
            cleared_count,
        )
        return updated_count

    def sync(self, *, refresh_locations=False, on_token_refreshed=None):
        """Synchronize activities from Strava into the local cache."""
        if self.client is None:
            raise RuntimeError("Strava client is not configured")

        latest_refresh_token = self.check_access()
        if on_token_refreshed:
            on_token_refreshed(latest_refresh_token)

        cutoff = datetime.datetime.now(datetime.UTC)

        def list_public_runs():
            runs = {}
            seen = set()
            for activity in self.client.get_activities(before=cutoff):
                activity_id = int(activity.id)
                if activity_id in seen:
                    raise ValueError("Strava returned a duplicate activity ID")
                seen.add(activity_id)
                if is_public_run(activity):
                    runs[activity_id] = activity
            return runs

        try:
            runs = list_public_runs()
            previous_count = self.session.query(Activity).count()
            if not runs or len(runs) < previous_count * 0.7:
                logger.warning(
                    "Checking unexpected public activity count (%d to %d)",
                    previous_count,
                    len(runs),
                )
                if runs.keys() != list_public_runs().keys():
                    raise RuntimeError("Inconsistent Strava listings; retry the sync")

            for activity in runs.values():
                update_or_create_activity(
                    self.session, activity, self.locations, refresh_locations
                )
            self._reconcile_activities(runs.keys())
            self.session.commit()
        except Exception:
            self.session.rollback()
            raise

        return latest_refresh_token

    def load(self):
        query = self.session.query(Activity).filter(Activity.distance > 0.1)
        query = query.filter(Activity.type == "Run", Activity.visibility == "everyone")

        activities = query.order_by(Activity.start_date_local)
        return [
            sanitize_activity_for_public(activity.to_dict()) for activity in activities
        ]
