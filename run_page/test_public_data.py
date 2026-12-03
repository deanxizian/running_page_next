import tempfile
import unittest
from pathlib import Path

from public_data import publish_snapshot, read_snapshot, split_public_activities
from test_validate_activities import valid_activity


class PublicDataTests(unittest.TestCase):
    def test_snapshot_replacement_withdraws_routes_and_preserves_change_time(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            row = valid_activity()
            original = publish_snapshot(root, [row])
            self.assertEqual(read_snapshot(root), ([row], {}, {}))
            older = {**original, "changed_at": "2025-01-01T00:00:00+00:00"}
            same = publish_snapshot(root, [row], older)
            self.assertEqual(same["changed_at"], older["changed_at"])
            empty = publish_snapshot(root, [], same)
            self.assertNotEqual(empty["revision"], same["revision"])
            self.assertFalse((root / "routes" / same["revision"]).exists())
            self.assertEqual(read_snapshot(root), ([], {}, {}))

    def test_splits_routes_without_mutating_activity_metadata(self):
        activities = [
            {
                "run_id": 1,
                "name": "Race",
                "distance": 10_000,
                "workout_type": 1,
                "summary_polyline": "race-route",
            },
            {
                "run_id": 2,
                "name": "Regular Run",
                "distance": 5_000,
                "workout_type": None,
                "summary_polyline": "regular-route",
            },
            {
                "run_id": 3,
                "name": "No Route",
                "distance": 5_000,
                "workout_type": None,
                "summary_polyline": "",
            },
        ]

        metadata, activity_routes, event_routes = split_public_activities(activities)

        self.assertTrue(all("summary_polyline" not in item for item in metadata))
        self.assertEqual(
            activity_routes,
            {"1": "race-route", "2": "regular-route"},
        )
        self.assertEqual(event_routes, {"1": "race-route"})
        self.assertEqual(activities[0]["summary_polyline"], "race-route")


if __name__ == "__main__":
    unittest.main()
