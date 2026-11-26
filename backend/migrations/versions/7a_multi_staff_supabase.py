"""Revision 7a_multi_staff_supabase — Multi-staff auth, audit, and solver lock tables.

Adds:
* ``user_profiles`` table (UUID PK matching Supabase ``auth.users.id``)
* ``solver_runs`` table (DB-backed lock and audit trail for CP-SAT runs)
* ``version`` (INTEGER NOT NULL DEFAULT 1) and ``updated_by`` (UUID/TEXT
  nullable) on mutable schedule tables: ``scheduled_class``,
  ``teaching_assignment``, ``locked_block``, ``specialization_slot``.
"""
revision = "7a_multi_staff_supabase"
down_revision = "6j_faculty_preferences"
description = "Phase 2: user_profiles, solver_runs, and optimistic locking columns"

NEW_TABLES_DDL = {
    "user_profiles": """CREATE TABLE IF NOT EXISTS user_profiles (
        id __UUID_TYPE__ NOT NULL PRIMARY KEY,
        email TEXT NOT NULL UNIQUE,
        full_name TEXT NOT NULL DEFAULT '',
        role TEXT NOT NULL DEFAULT 'viewer',
        is_active BOOLEAN NOT NULL DEFAULT true,
        created_at __TIMESTAMPTZ__ NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at __TIMESTAMPTZ__ NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT ck_user_profiles_role CHECK (role IN ('admin', 'coordinator', 'viewer'))
    )""",
    "solver_runs": """CREATE TABLE IF NOT EXISTS solver_runs (
        id INTEGER NOT NULL PRIMARY KEY,
        status TEXT NOT NULL DEFAULT 'queued',
        started_by __UUID_TYPE__,
        started_at __TIMESTAMPTZ__ NOT NULL DEFAULT CURRENT_TIMESTAMP,
        finished_at __TIMESTAMPTZ__,
        error_message TEXT,
        CONSTRAINT ck_solver_runs_status CHECK (status IN ('queued', 'running', 'completed', 'failed'))
    )""",
}

VERSIONED_TABLES = (
    "scheduled_class",
    "teaching_assignment",
    "locked_block",
    "specialization_slot",
)


def _render_sql(conn, sql):
    from backend.migrations.versions._helpers import dialect_name
    is_pg = dialect_name(conn) == "postgresql"
    uuid_type = "UUID" if is_pg else "CHAR(36)"
    ts_type = "TIMESTAMPTZ" if is_pg else "TIMESTAMP"
    return sql.replace("__UUID_TYPE__", uuid_type).replace("__TIMESTAMPTZ__", ts_type)


def upgrade(conn):
    from backend.migrations.versions._helpers import ensure_column, ensure_table
    for table, create_sql in NEW_TABLES_DDL.items():
        ensure_table(conn, table, _render_sql(conn, create_sql))
    for table in VERSIONED_TABLES:
        ensure_column(
            conn,
            table,
            "version",
            f"ALTER TABLE {table} ADD COLUMN version INTEGER NOT NULL DEFAULT 1",
        )
        ensure_column(
            conn,
            table,
            "updated_by",
            _render_sql(conn, f"ALTER TABLE {table} ADD COLUMN updated_by __UUID_TYPE__"),
        )


def downgrade(conn):
    from backend.migrations.versions._helpers import exec_sql
    for table in reversed(VERSIONED_TABLES):
        exec_sql(conn, f"ALTER TABLE {table} DROP COLUMN updated_by")
        exec_sql(conn, f"ALTER TABLE {table} DROP COLUMN version")
    exec_sql(conn, "DROP TABLE IF EXISTS solver_runs")
    exec_sql(conn, "DROP TABLE IF EXISTS user_profiles")
