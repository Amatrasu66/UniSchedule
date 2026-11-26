"""UniSchedule database migrations (introduced Phase 6C, dialect-agnostic in Phase 2).

Zero-dependency, versioned migration runner supporting both SQLite and
PostgreSQL via SQLAlchemy (while remaining compatible with raw sqlite3
connections in unit tests).

Usage (from the repository root):

    python -m backend.migrate --db <path-to-copy.db> upgrade
    python -m backend.migrate --url postgresql://... upgrade
    DATABASE_URL=postgresql://... python -m backend.migrate upgrade
"""
import argparse
import importlib
import os
import pkgutil
import sys
from datetime import datetime, timezone

from sqlalchemy import create_engine

from backend import migrations  # noqa: F401  (ensures package import path)
import backend.migrations.versions as versions_pkg
from backend.migrations.versions._helpers import exec_sql, is_sqlite_conn

LIVE_DB = os.path.join(os.path.dirname(os.path.abspath(__file__)), "instance", "timetable.db")


def normalize_database_url(url: str) -> str:
    """Ensure PostgreSQL URLs use the psycopg v3 driver for SQLAlchemy 2.x."""
    if url.startswith("postgres://"):
        return "postgresql+psycopg://" + url[len("postgres://"):]
    if url.startswith("postgresql://"):
        return "postgresql+psycopg://" + url[len("postgresql://"):]
    return url


def _load_revisions():
    revs = {}
    for mod in pkgutil.iter_modules(versions_pkg.__path__):
        m = importlib.import_module(f"{versions_pkg.__name__}.{mod.name}")
        if not getattr(m, "revision", None) or not hasattr(m, "upgrade"):
            continue
        revs[m.revision] = m
    # Order by down_revision chain (single linear history).
    ordered, seen = [], set()

    def visit(rev):
        if rev in seen or rev not in revs:
            return
        parent = getattr(revs[rev], "down_revision", None)
        if parent:
            visit(parent)
        seen.add(rev)
        ordered.append(rev)

    for rev in sorted(revs):
        visit(rev)
    return [(r, revs[r]) for r in ordered]


def _ensure_version_table(conn):
    exec_sql(
        conn,
        "CREATE TABLE IF NOT EXISTS schema_migrations ("
        "revision VARCHAR(80) PRIMARY KEY, "
        "applied_at VARCHAR(40) NOT NULL)",
    )


def applied_revisions(conn):
    _ensure_version_table(conn)
    return {r[0] for r in exec_sql(conn, "SELECT revision FROM schema_migrations")}


def cmd_status(conn):
    applied = applied_revisions(conn)
    for rev, mod in _load_revisions():
        state = "applied" if rev in applied else "pending"
        print(f"{rev:30s} {state:10s} {getattr(mod, 'description', '')}")
    return 0


def _commit(conn):
    conn.commit()


def cmd_upgrade(conn):
    applied = applied_revisions(conn)
    did = 0
    for rev, mod in _load_revisions():
        if rev in applied:
            continue
        mod.upgrade(conn)
        ts = datetime.now(timezone.utc).isoformat()
        if is_sqlite_conn(conn):
            conn.execute(
                "INSERT INTO schema_migrations (revision, applied_at) VALUES (?, ?)",
                (rev, ts),
            )
        else:
            exec_sql(
                conn,
                "INSERT INTO schema_migrations (revision, applied_at) VALUES (:rev, :ts)",
                {"rev": rev, "ts": ts},
            )
        _commit(conn)
        print(f"upgraded {rev}")
        did += 1
    if not did:
        print("already up to date")
    return 0


def cmd_downgrade(conn, args):
    applied = applied_revisions(conn)
    chain = [(r, m) for r, m in _load_revisions() if r in applied]
    if not chain:
        print("nothing applied — nothing to downgrade")
        return 0
    target = args.to
    while chain and (target is None or chain[-1][0] != target):
        rev, mod = chain.pop()
        if not hasattr(mod, "downgrade"):
            print(f"revision {rev} has no downgrade — aborting")
            return 1
        if target is not None and rev == target:
            chain.append((rev, mod))
            break
        mod.downgrade(conn)
        if is_sqlite_conn(conn):
            conn.execute("DELETE FROM schema_migrations WHERE revision = ?", (rev,))
        else:
            exec_sql(
                conn,
                "DELETE FROM schema_migrations WHERE revision = :rev",
                {"rev": rev},
            )
        _commit(conn)
        print(f"downgraded {rev}")
        if target is None:
            break
    return 0


def main(argv=None):
    parser = argparse.ArgumentParser(description="UniSchedule DB migrations")
    parser.add_argument("--db", default=None, help="SQLite file to migrate (a COPY, never live)")
    parser.add_argument("--url", default=None, help="SQLAlchemy database URL (defaults to DATABASE_URL)")
    parser.add_argument("--allow-live", action="store_true",
                        help="Required to touch the live backend/instance/timetable.db")
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("status")
    sub.add_parser("upgrade")
    down = sub.add_parser("downgrade")
    down.add_argument("--to", default=None, help="downgrade down to (but not including) revision")
    args = parser.parse_args(argv)

    if args.db:
        live = os.path.abspath(LIVE_DB) == os.path.abspath(args.db)
        if live and not args.allow_live:
            print(f"REFUSED: {args.db} is the live database. "
                  f"Migrate a copy, or pass --allow-live explicitly.")
            return 2
        db_url = f"sqlite:///{os.path.abspath(args.db)}"
    else:
        raw_url = args.url or os.environ.get("DATABASE_URL")
        if not raw_url:
            print("ERROR: Provide --db <path>, --url <url>, or set DATABASE_URL.")
            return 2
        db_url = normalize_database_url(raw_url)

    engine = create_engine(db_url)
    try:
        with engine.connect() as conn:
            if args.command == "status":
                return cmd_status(conn)
            if args.command == "upgrade":
                return cmd_upgrade(conn)
            if args.command == "downgrade":
                return cmd_downgrade(conn, args)
    finally:
        engine.dispose()
    return 0


if __name__ == "__main__":
    sys.exit(main())
