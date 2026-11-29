"""PostgreSQL backup helper for UniSchedule (Supabase PostgreSQL).

Runs ``pg_dump`` against ``DATABASE_URL`` and writes a timestamped custom-format
dump file into ``BACKUP_DIR`` (default: ``./backups/``), pruning old dumps
beyond ``BACKUP_KEEP_LAST`` (default: ``30``).

Usage (from the repository root):

    python -m backend.backup
"""
import os
import shutil
import subprocess
import sys
from datetime import datetime, timezone
from dotenv import load_dotenv

_BACKEND_DIR = os.path.dirname(os.path.abspath(__file__))
_ROOT_DIR = os.path.dirname(_BACKEND_DIR)

load_dotenv()
if os.path.isfile(os.path.join(_ROOT_DIR, ".env")):
    load_dotenv(os.path.join(_ROOT_DIR, ".env"))

BACKUP_DIR = os.environ.get("BACKUP_DIR", os.path.join(_ROOT_DIR, "backups"))
KEEP_LAST = int(os.environ.get("BACKUP_KEEP_LAST", "30"))


def _pg_dump_url(raw_url: str) -> str:
    url = (raw_url or "").strip()
    if url.startswith("postgresql+psycopg://"):
        return "postgresql://" + url[len("postgresql+psycopg://"):]
    if url.startswith("postgres://"):
        return "postgresql://" + url[len("postgres://"):]
    return url


def main() -> int:
    raw_url = os.environ.get("DATABASE_URL", "").strip()
    pg_url = _pg_dump_url(raw_url)
    if not pg_url or not pg_url.startswith("postgresql://"):
        print(
            "ERROR: DATABASE_URL must be set to a PostgreSQL URL "
            "(postgresql://...) before running backups.",
            file=sys.stderr,
        )
        return 1

    pg_dump_bin = shutil.which("pg_dump")
    if not pg_dump_bin:
        print(
            "ERROR: `pg_dump` is not installed or not on PATH. "
            "Install PostgreSQL client tools (e.g. `postgresql-client`) to "
            "run database backups.",
            file=sys.stderr,
        )
        return 1

    os.makedirs(BACKUP_DIR, exist_ok=True)
    stamp = datetime.now(timezone.utc).strftime("%Y%m%d-%H%M%S")
    dest = os.path.join(BACKUP_DIR, f"timetable-{stamp}.dump")

    cmd = [
        pg_dump_bin,
        "--format=custom",
        "--no-owner",
        "--no-privileges",
        "--file",
        dest,
        pg_url,
    ]
    result = subprocess.run(cmd, check=False)
    if result.returncode != 0:
        if os.path.exists(dest):
            os.remove(dest)
        print(f"ERROR: pg_dump exited with code {result.returncode}.", file=sys.stderr)
        return result.returncode

    print(f"Backed up PostgreSQL database -> {dest}")

    backups = sorted(
        (
            f
            for f in os.listdir(BACKUP_DIR)
            if f.startswith("timetable-") and f.endswith(".dump")
        ),
        reverse=True,
    )
    for old in backups[KEEP_LAST:]:
        os.remove(os.path.join(BACKUP_DIR, old))
        print(f"Pruned old backup: {old}")

    return 0


if __name__ == "__main__":
    sys.exit(main())
