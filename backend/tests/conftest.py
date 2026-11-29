"""Pytest session safety guards for UniSchedule."""
import os


def pytest_configure(config):
    """Ensure automated tests never run against a live Supabase database."""
    os.environ["TESTING"] = "1"
    db_url = (os.environ.get("DATABASE_URL") or "").lower()
    if "supabase.co" in db_url or "pooler.supabase.com" in db_url:
        raise RuntimeError(
            "REFUSED: pytest must never run with DATABASE_URL pointing to Supabase. "
            "Unset DATABASE_URL or use an isolated test database."
        )
