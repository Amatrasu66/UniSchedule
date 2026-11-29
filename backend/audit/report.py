"""Audit report aggregation, schema footprint summary, and CLI."""
import argparse
import os
import sys
from backend.audit.checks import (
    DEFAULT_DB,
    SIXC_COLUMNS,
    SIXC_TABLES,
    _SAReadOnlyConn,
    _table_cols,
    _table_names,
    audit_locked_blocks,
    audit_snapshot,
    audit_specializations,
    check_required_schema,
    load_snapshot,
    open_readonly,
)


def report_6c_footprint(conn):
    """Explicit NOTE when the Phase 6C additive schema is absent.

    Returns the note string (empty when the footprint is present). Never
    migrates, creates, or repairs anything.
    """
    tables = _table_names(conn)
    missing_cols = [f"{t}.{c}" for t, c in SIXC_COLUMNS
                    if t in tables and c not in _table_cols(conn, t)]
    missing_tables = [t for t in SIXC_TABLES if t not in tables]
    if not missing_cols and not missing_tables:
        return ""
    bits = []
    if missing_cols:
        bits.append("columns: " + ", ".join(sorted(missing_cols)))
    if missing_tables:
        bits.append("tables: " + ", ".join(sorted(missing_tables)))
    return ("NOTE: Database schema is missing Phase 6C additive schema "
            f"({'; '.join(bits)}). Running legacy-compatible audit on "
            "pre-migration columns only; no migration was performed.")


def report_6e_footprint(conn):
    """Explicit NOTE when the Phase 6E assignment-link column is absent.

    Never migrates or repairs; a 6C-schema database stays auditable for
    locked blocks on its legacy columns.
    """
    try:
        tables = _table_names(conn)
    except Exception:
        return ""
    if "locked_block" not in tables:
        return ""
    try:
        cols = _table_cols(conn, "locked_block")
    except Exception:
        return ""
    if "assignment_id" not in cols:
        return ("NOTE: locked_block table is missing the Phase 6E "
                "assignment_id column. Auditing locked blocks on legacy "
                "columns only; no migration was performed.")
    return ""


def _run_audit_conn(conn):
    schema_problems = check_required_schema(conn)
    if schema_problems:
        print("ERROR: Database schema is missing required audit inputs:")
        for sp in schema_problems:
            print(" -", sp)
        print("The audit does not migrate databases. Run an explicit "
              "migration command first (see backend/migrate.py --help).")
        return 2, []
    note = report_6c_footprint(conn)
    note_6e = report_6e_footprint(conn)
    if note_6e and note:
        note = note + "\n" + note_6e
    elif note_6e:
        note = note_6e
    snap = load_snapshot(conn)

    print(f"Auditing {len(snap['classes'])} scheduled class blocks...\n")
    if note:
        print(note + "\n")
    problems, _ = audit_snapshot(snap)
    if problems:
        print(f"[FAIL] {len(problems)} PROBLEM(S) FOUND:\n")
        for p in problems:
            print(" -", p)
        return 1, problems
    print("[OK] No conflicts found: rooms, faculty, and student groups are never "
          "double-booked, no session crosses the break, room type/capacity/equipment "
          "always match, no faculty member exceeds the consecutive-teaching limit, "
          "no lab group's practical overlaps a whole-section theory class for its "
          "own section, and no section has three consecutive theory periods in "
          "one teaching segment of a day.")
    return 0, []


def run_audit(db_path):
    """Audit the SQLite database at `db_path` read-only.

    Returns (exit_code, problems). Prints the human-readable report.
    Never writes, migrates, or creates schema.
    """
    try:
        conn = open_readonly(db_path)
    except FileNotFoundError as exc:
        print(f"ERROR: {exc}")
        return 2, []
    try:
        with conn:
            return _run_audit_conn(conn)
    finally:
        conn.close()


def run_audit_url(database_url):
    """Audit a PostgreSQL database URL in a strictly READ ONLY transaction."""
    from sqlalchemy import create_engine, text as sa_text
    url = (database_url or "").strip()
    if url.startswith("postgres://"):
        url = "postgresql+psycopg://" + url[len("postgres://"):]
    elif url.startswith("postgresql://"):
        url = "postgresql+psycopg://" + url[len("postgresql://"):]

    engine = create_engine(url)
    try:
        with engine.connect() as sa_conn:
            sa_conn.execute(sa_text("SET TRANSACTION READ ONLY"))
            return _run_audit_conn(_SAReadOnlyConn(sa_conn))
    finally:
        engine.dispose()


def main(argv=None):
    from dotenv import load_dotenv
    load_dotenv()
    parser = argparse.ArgumentParser(
        description="Read-only audit of a generated timetable. "
                    "Never writes to the database.")
    parser.add_argument("--db", default=DEFAULT_DB,
                        help="Optional SQLite file path for offline/test audits.")
    parser.add_argument("--url", default=None,
                        help="PostgreSQL database URL (defaults to DATABASE_URL).")
    args = parser.parse_args(argv)
    if args.db:
        code, _ = run_audit(args.db)
        return code
    raw_url = (args.url or os.environ.get("DATABASE_URL") or "").strip()
    if not raw_url:
        print("ERROR: DATABASE_URL is required (or pass --db <sqlite-file> "
              "for an offline SQLite audit).")
        return 2
    code, _ = run_audit_url(raw_url)
    return code


if __name__ == "__main__":
    sys.exit(main())
