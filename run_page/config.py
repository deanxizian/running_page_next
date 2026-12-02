from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SQL_FILE = ROOT / "run_page" / "data.db"
TOKEN_FILE = ROOT / ".local" / "strava-refresh-token"
DATA_DIR = ROOT / "public" / "data"
