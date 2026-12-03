import os
import sqlite3
import stat
import tempfile
import unittest
from datetime import timedelta
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

import polyline
from generator import Generator, is_public_run
from generator.db import Activity, update_or_create_activity
from generator.location import LocationResolver
from generator.privacy import (
    _haversine,
    public_location_for,
    sanitize_activity_for_public,
    trim_route_for_public,
)
from strava_sync import persist_token, write_private_text
from stravalib.model import SummaryActivity


def strava_activity(
    run_id,
    *,
    average_speed=2.8,
    workout_type=None,
    summary_polyline="",
    moving_time=3600,
    start_date_local="2026-07-20T08:00:00Z",
):
    return SummaryActivity.model_validate(
        {
            "id": run_id,
            "visibility": "everyone",
            "private": False,
            "athlete": {"id": 79546855, "id_str": "79546855"},
            "name": f"Run {run_id}",
            "distance": 10_000,
            "moving_time": moving_time,
            "elapsed_time": moving_time,
            "type": "Run",
            "sport_type": "Run",
            "workout_type": workout_type,
            "start_date": "2026-07-20T00:00:00Z",
            "start_date_local": start_date_local,
            "location_country": "France",
            "start_latlng": None,
            "average_heartrate": 150,
            "average_speed": average_speed,
            "total_elevation_gain": 30,
            "map": {"summary_polyline": summary_polyline},
        }
    )


def configure_mock_strava(generator):
    generator.client_id = "123"
    generator.client_secret = "secret"
    generator.refresh_token = "refresh"
    generator.client = MagicMock()
    return generator.client


def cached_activity(run_id, activity_type="Run", summary_polyline=""):
    return Activity(
        run_id=run_id,
        name=f"Cached {run_id}",
        distance=5_000,
        moving_time=timedelta(minutes=30),
        elapsed_time=timedelta(minutes=30),
        type=activity_type,
        visibility="everyone",
        workout_type=None,
        start_date=f"2026-07-{run_id:02d} 00:00:00",
        start_date_local=f"2026-07-{run_id:02d} 08:00:00",
        location_country="France",
        average_heartrate=None,
        average_speed=2.8,
        elevation_gain=10,
        summary_polyline=summary_polyline,
    )


class PublicActivityTests(unittest.TestCase):
    def test_trims_exact_route_length_from_both_ends(self):
        coordinates = [(31.0 + index * 0.001, 121.0) for index in range(4)]
        trimmed = polyline.decode(
            trim_route_for_public(polyline.encode(coordinates), trim_m=10)
        )

        self.assertAlmostEqual(
            _haversine(*coordinates[0], *trimmed[0]),
            10,
            delta=1,
        )
        self.assertAlmostEqual(
            _haversine(*coordinates[-1], *trimmed[-1]),
            10,
            delta=1,
        )

    def test_keeps_later_route_points_that_reenter_the_start_area(self):
        coordinates = [
            (31.0, 121.0),
            (31.0002, 121.0),
            (31.001, 121.0),
            (31.00001, 121.00001),
            (31.001, 121.001),
            (31.002, 121.001),
        ]
        trimmed = polyline.decode(
            trim_route_for_public(polyline.encode(coordinates), trim_m=10)
        )

        self.assertTrue(
            any(_haversine(*coordinates[0], *point) < 5 for point in trimmed[1:-1])
        )

    def test_drops_routes_shorter_than_both_hidden_ends(self):
        coordinates = [(31.0, 121.0), (31.0001, 121.0)]

        self.assertEqual(
            trim_route_for_public(polyline.encode(coordinates), trim_m=10),
            "",
        )

    def test_location_export_keeps_only_coarse_administrative_parts(self):
        location = "广富林路, 徐汇区, 上海市, 中国, 200030"

        self.assertEqual(public_location_for(location), "徐汇区, 上海市, 中国")
        self.assertEqual(
            public_location_for(
                "123 Main Street, Boston, Massachusetts, 02110, United States"
            ),
            "Massachusetts, United States",
        )

    def test_missing_route_stays_empty_instead_of_reusing_another_route(self):
        outdoor_route = polyline.encode([(31.0, 121.0), (31.01, 121.01)])
        outdoor = sanitize_activity_for_public(
            {
                "run_id": 1,
                "summary_polyline": outdoor_route,
                "location_country": "上海市, 中国",
            }
        )
        missing_route = sanitize_activity_for_public(
            {
                "run_id": 2,
                "summary_polyline": "",
                "location_country": "",
            }
        )

        self.assertTrue(outdoor["summary_polyline"])
        self.assertEqual(missing_route["summary_polyline"], "")
        self.assertEqual(missing_route["location_country"], "")

    def test_public_route_trimming_does_not_change_activity_metrics(self):
        activity = {
            "run_id": 1,
            "distance": 10_000,
            "moving_time": "1:00:00",
            "average_speed": 2.8,
            "summary_polyline": polyline.encode([(31.0, 121.0), (31.01, 121.01)]),
            "location_country": "松江区, 上海市, 中国",
        }

        sanitized = sanitize_activity_for_public(activity)

        self.assertEqual(sanitized["distance"], activity["distance"])
        self.assertEqual(sanitized["moving_time"], activity["moving_time"])
        self.assertEqual(sanitized["average_speed"], activity["average_speed"])


class SyncTests(unittest.TestCase):
    def test_successful_full_sync_reconciles_stale_runs(self):
        with tempfile.TemporaryDirectory() as temporary_directory:
            generator = Generator(os.path.join(temporary_directory, "data.db"))
            generator.session.add_all(
                [
                    cached_activity(1),
                    cached_activity(2),
                    cached_activity(3, "Ride"),
                ]
            )
            generator.session.commit()
            client = configure_mock_strava(generator)
            client.refresh_access_token.return_value = {
                "access_token": "access",
                "refresh_token": "rotated",
            }
            client.get_activities.return_value = [
                strava_activity(2),
                strava_activity(4, workout_type=1),
            ]
            persisted_tokens = []

            latest_token = generator.sync(
                on_token_refreshed=persisted_tokens.append,
            )
            remaining_ids = {
                activity.run_id for activity in generator.session.query(Activity)
            }

            self.assertEqual(latest_token, "rotated")
            self.assertEqual(persisted_tokens, ["rotated"])
            self.assertEqual(remaining_ids, {2, 4})
            self.assertEqual(generator.session.get(Activity, 4).average_heartrate, 150)
            self.assertEqual(generator.session.get(Activity, 4).workout_type, 1)
            self.assertEqual(
                generator.session.get(Activity, 4).moving_time,
                timedelta(hours=1),
            )
            self.assertEqual(generator.session.get(Activity, 4).type, "Run")
            client.refresh_access_token.assert_called_once_with(
                client_id=123,
                client_secret="secret",
                refresh_token="refresh",
            )
            exported_race = next(
                activity for activity in generator.load() if activity["run_id"] == 4
            )
            self.assertEqual(exported_race["workout_type"], 1)
            for private_cache_field in ("type", "start_date", "streak", "subtype"):
                self.assertNotIn(private_cache_field, exported_race)

    def test_every_sync_reconciles_cached_runs(self):
        with tempfile.TemporaryDirectory() as temporary_directory:
            generator = Generator(os.path.join(temporary_directory, "data.db"))
            generator.session.add_all([cached_activity(1), cached_activity(2)])
            generator.session.commit()
            client = configure_mock_strava(generator)
            client.refresh_access_token.return_value = {
                "access_token": "access",
                "refresh_token": "rotated",
            }
            client.get_activities.return_value = [strava_activity(2)]

            generator.sync()

            remaining_ids = {
                activity.run_id for activity in generator.session.query(Activity)
            }
            self.assertEqual(remaining_ids, {2})

    def test_existing_cache_gets_new_activity_columns(self):
        with tempfile.TemporaryDirectory() as temporary_directory:
            db_path = os.path.join(temporary_directory, "data.db")
            with sqlite3.connect(db_path) as connection:
                connection.execute(
                    "CREATE TABLE activities "
                    "(run_id INTEGER PRIMARY KEY, subtype VARCHAR)"
                )

            generator = Generator(db_path)
            with sqlite3.connect(db_path) as connection:
                columns = {
                    row[1]
                    for row in connection.execute("PRAGMA table_info(activities)")
                }

            generator.session.close()
            self.assertIn("workout_type", columns)
            self.assertIn("weather_temperature", columns)

    def test_enriches_only_uncached_races_with_weather(self):
        with tempfile.TemporaryDirectory() as temporary_directory:
            generator = Generator(os.path.join(temporary_directory, "data.db"))
            route = polyline.encode([(31.0, 121.0), (31.01, 121.01)])
            uncached_race = cached_activity(1, summary_polyline=route)
            uncached_race.workout_type = 1
            cached_race = cached_activity(2, summary_polyline=route)
            cached_race.name = "上海半程马拉松"
            cached_race.distance = 21_100
            cached_race.weather_temperature = 18.2
            regular_run = cached_activity(3, summary_polyline=route)
            regular_run.weather_temperature = 22.0
            generator.session.add_all([uncached_race, cached_race, regular_run])
            generator.session.commit()

            with patch(
                "generator.temperature_for_activity",
                return_value=13.4,
            ) as lookup:
                updated_count = generator.enrich_race_weather()
                second_updated_count = generator.enrich_race_weather()

            self.assertEqual(updated_count, 1)
            self.assertEqual(second_updated_count, 0)
            lookup.assert_called_once_with(uncached_race)
            self.assertEqual(uncached_race.weather_temperature, 13.4)
            self.assertEqual(cached_race.weather_temperature, 18.2)
            self.assertIsNone(regular_run.weather_temperature)

            exported = {run["run_id"]: run for run in generator.load()}
            self.assertEqual(exported[1]["weather_temperature"], 13.4)
            self.assertEqual(exported[2]["weather_temperature"], 18.2)
            self.assertNotIn("weather_temperature", exported[3])

    def test_changed_weather_inputs_invalidate_cached_race_temperature(self):
        with tempfile.TemporaryDirectory() as temporary_directory:
            generator = Generator(os.path.join(temporary_directory, "data.db"))
            old_route = polyline.encode([(31.0, 121.0), (31.01, 121.01)])
            new_route = polyline.encode([(22.5, 114.0), (22.51, 114.01)])
            race = cached_activity(1, summary_polyline=old_route)
            race.workout_type = 1
            race.weather_temperature = 18.2
            generator.session.add(race)
            generator.session.commit()

            update_or_create_activity(
                generator.session,
                strava_activity(
                    1,
                    workout_type=1,
                    summary_polyline=new_route,
                ),
                generator.locations,
            )

            self.assertIsNone(race.weather_temperature)
            with patch(
                "generator.temperature_for_activity",
                return_value=24.6,
            ) as lookup:
                updated_count = generator.enrich_race_weather()

            self.assertEqual(updated_count, 1)
            lookup.assert_called_once_with(race)
            self.assertEqual(race.weather_temperature, 24.6)

    def test_sync_failure_rolls_back_updates_and_skips_reconciliation(self):
        with tempfile.TemporaryDirectory() as temporary_directory:
            generator = Generator(os.path.join(temporary_directory, "data.db"))
            generator.session.add(cached_activity(1))
            generator.session.commit()
            client = configure_mock_strava(generator)
            client.refresh_access_token.return_value = {
                "access_token": "access",
                "refresh_token": "rotated",
            }
            client.get_activities.return_value = [
                strava_activity(2),
                strava_activity(3, average_speed=None),
            ]
            persisted_tokens = []

            with self.assertRaises(TypeError):
                generator.sync(
                    on_token_refreshed=persisted_tokens.append,
                )

            remaining_ids = {
                activity.run_id for activity in generator.session.query(Activity)
            }
            self.assertEqual(persisted_tokens, ["rotated"])
            self.assertEqual(remaining_ids, {1})

    def test_geocoding_reuses_coarse_location_and_limits_requests(self):
        run = SimpleNamespace(
            location_country="China", start_latlng=SimpleNamespace(lat=1, lon=2)
        )
        reverse = MagicMock(return_value="上海市, 中国")
        sleep = MagicMock()
        resolver = LocationResolver(reverse=reverse, sleep=sleep, clock=lambda: 100)
        self.assertEqual(resolver.resolve(run), "上海市, 中国")
        self.assertEqual(resolver.resolve(run), "上海市, 中国")
        self.assertEqual(
            resolver.resolve(run, "徐汇区, 上海市, 中国"), "徐汇区, 上海市, 中国"
        )
        reverse.assert_called_once()
        run.start_latlng.lat = 3
        resolver.resolve(run)
        sleep.assert_called_once_with(15)

    def test_geocoding_failures_do_not_expose_coordinates_or_disable_other_instances(
        self,
    ):
        run = SimpleNamespace(
            location_country="China", start_latlng=SimpleNamespace(lat=1.2345, lon=2)
        )
        reverse = MagicMock(side_effect=RuntimeError("1.2345"))
        resolver = LocationResolver(reverse=reverse, sleep=lambda _: None)
        with self.assertLogs("generator.location", level="WARNING") as logs:
            self.assertEqual(resolver.resolve(run), "China")
            self.assertEqual(resolver.resolve(run), "China")
        self.assertNotIn("1.2345", str(logs.output))
        self.assertEqual(reverse.call_count, 2)
        other = LocationResolver(reverse=lambda *args, **kwargs: "上海市, 中国")
        self.assertEqual(other.resolve(run), "上海市, 中国")

    def test_requires_explicit_public_visibility_and_running_type(self):
        run = strava_activity(1)
        self.assertTrue(is_public_run(run))
        for visibility in (None, "followers_only", "only_me", "unexpected"):
            self.assertFalse(
                is_public_run(run.model_copy(update={"visibility": visibility}))
            )
        self.assertFalse(is_public_run(run.model_copy(update={"private": True})))
        self.assertFalse(is_public_run(run.model_copy(update={"type": "Ride"})))

    def test_inconsistent_empty_listing_preserves_cache(self):
        with tempfile.TemporaryDirectory() as directory:
            generator = Generator(os.path.join(directory, "data.db"))
            generator.session.add(cached_activity(1))
            generator.session.commit()
            client = configure_mock_strava(generator)
            client.get_activities.side_effect = [[], [strava_activity(1)]]
            with self.assertRaisesRegex(RuntimeError, "Inconsistent"):
                generator.sync()
            self.assertIsNotNone(generator.session.get(Activity, 1))
            client.get_activities.side_effect = [[], []]
            generator.sync()
            self.assertEqual(generator.load(), [])

    def test_unchanged_token_is_never_written_back_to_github(self):
        with (
            tempfile.TemporaryDirectory() as directory,
            patch("strava_sync.subprocess.run") as gh,
        ):
            output = os.path.join(directory, "token")
            persist_token(output, "prior", "prior", "owner/project")
            gh.assert_not_called()
            gh.return_value.returncode = 0
            persist_token(output, "prior", "new-value", "owner/project")
            self.assertEqual(gh.call_args.kwargs["input"], "new-value")
            self.assertNotIn("new-value", gh.call_args.args[0])

    def test_rotated_token_file_is_owner_only(self):
        with tempfile.TemporaryDirectory() as temporary_directory:
            path = os.path.join(temporary_directory, "refresh-token")
            write_private_text(path, "rotated")

            mode = stat.S_IMODE(os.stat(path).st_mode)

            self.assertEqual(mode, 0o600)
            with open(path) as token_file:
                self.assertEqual(token_file.read(), "rotated")


if __name__ == "__main__":
    unittest.main()
