"""Audit report aggregation, schema footprint summary, and CLI."""
import argparse
import os
import sys
from backend.audit.checks import (
    DEFAULT_DB,
    SIXC_COLUMNS,
    SIXC_TABLES,
    _table_cols,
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
    tables = {r[0] for r in conn.execute(
        "SELECT name FROM sqlite_master WHERE type='table'")}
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
        tables = {r[0] for r in conn.execute(
            "SELECT name FROM sqlite_master WHERE type='table'")}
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


def run_audit(db_path):
    """Audit the database at `db_path` read-only.

    Returns (exit_code, problems). Prints the human-readable report.
    Never writes, migrates, or creates schema.
    """
    try:
        conn = open_readonly(db_path)
    except FileNotFoundError as exc:
        print(f"ERROR: {exc}")
        return 2, []
    with conn:
        schema_problems = check_required_schema(conn)
        if schema_problems:
            print("ERROR: Database schema is missing required audit inputs:")
            for sp in schema_problems:
                print(f" - {sp}")
            print("The audit does not migrate databases. Copy the database "
                  "and run an explicit migration command first "
                  "(see backend/migrate.py --help).")
            return 2, []
        note = report_6c_footprint(conn)
        note_6e = report_6e_footprint(conn)
        if note_6e and note:
            note = note + "\n" + note_6e
        elif note_6e:
            note = note_6e
        snap = load_snapshot(conn)
    # Connection closed before analysis: the audit holds a plain snapshot.
    conn.close()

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


def main(argv=None):
    parser = argparse.ArgumentParser(
        description="Read-only audit of a generated timetable. "
                    "Never writes to the database.")
    parser.add_argument("--db", default=DEFAULT_DB,
                        help="SQLite file to audit (default: %(default)s). "
                             "Use a copy for diagnostics; the audit never "
                             "modifies the file.")
    args = parser.parse_args(argv)
    code, _ = run_audit(args.db)
    return code


if __name__ == "__main__":
    sys.exit(main())
