import argparse
import fcntl
import json
import logging
import os
import subprocess
import tempfile
import time
from pathlib import Path

from config import DATA_DIR, SQL_FILE, TOKEN_FILE
from generator import Generator
from generator.db import write_enrichment_cache
from public_data import publish_snapshot

logger = logging.getLogger(__name__)


def write_private_text(path, value):
    output = Path(path)
    output.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(mode="w", dir=output.parent, delete=False) as temp:
        try:
            temp.write(value)
            temp.flush()
            os.fsync(temp.fileno())
            os.replace(temp.name, output)
        finally:
            Path(temp.name).unlink(missing_ok=True)


def persist_token(output, previous, token, repository):
    write_private_text(output, token)
    if not repository or token == previous:
        return
    for attempt in range(5):
        result = subprocess.run(
            [
                "gh",
                "secret",
                "set",
                "STRAVA_CLIENT_REFRESH_TOKEN",
                "--repo",
                repository,
            ],
            input=token,
            text=True,
            capture_output=True,
            check=False,
        )
        if result.returncode == 0:
            return
        if attempt < 4:
            time.sleep(2**attempt)
    raise RuntimeError("Could not persist rotated Strava credential in GitHub")


def main():
    parser = argparse.ArgumentParser(
        description="Publish explicitly public Strava runs"
    )
    parser.add_argument("--refresh-locations", action="store_true")
    parser.add_argument("--refresh-token-output", type=Path, default=TOKEN_FILE)
    parser.add_argument("--previous-status", type=Path)
    parser.add_argument("--cache-output", type=Path)
    parser.add_argument(
        "--github-repository", help="Persist a rotated token to this repository"
    )
    options = parser.parse_args()
    token_path = options.refresh_token_output
    token_path.parent.mkdir(parents=True, mode=0o700, exist_ok=True)
    # Serialize local readers and writers before reading the latest credential.
    with (token_path.parent / (token_path.name + ".lock")).open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        token = (
            token_path.read_text().strip()
            if token_path.is_file()
            else os.environ["STRAVA_CLIENT_REFRESH_TOKEN"]
        )
        generator = Generator(SQL_FILE)
        try:
            generator.set_strava_config(
                os.environ["STRAVA_CLIENT_ID"],
                os.environ["STRAVA_CLIENT_SECRET"],
                token,
            )
            generator.sync(
                refresh_locations=options.refresh_locations,
                on_token_refreshed=lambda new: persist_token(
                    token_path, token, new, options.github_repository
                ),
            )
            generator.enrich_race_weather()
            source = options.previous_status or DATA_DIR / "status.json"
            previous = (
                json.loads(source.read_text())
                if source.is_file() and source.stat().st_size
                else {}
            )
            publish_snapshot(DATA_DIR, generator.load(), previous)
            if options.cache_output:
                write_enrichment_cache(generator.session, options.cache_output)
        finally:
            generator.session.close()


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    # Libraries can log response bodies and request URLs containing coordinates.
    for library in ("stravalib", "urllib3", "geopy"):
        logging.getLogger(library).setLevel(logging.CRITICAL)
    try:
        main()
    except Exception as exc:
        logger.error("Strava sync did not publish a snapshot (%s)", type(exc).__name__)
        raise SystemExit(1) from None
