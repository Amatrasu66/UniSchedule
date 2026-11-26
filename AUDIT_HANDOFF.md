# Technical Audit Handoff — `timetable-v3`

This document is a strictly read-only, evidence-based technical audit of the `timetable-V3` repository.

---

## 1. Runtime Architecture, Dependencies & Deployment Config

### Backend Dependencies (`backend/requirements.txt`)
All 9 backend dependencies are **strictly pinned** (`==`):
- `Flask==3.0.3`
- `Flask-SQLAlchemy==3.1.1`
- `Flask-Login==0.6.3`
- `ortools==9.15.6755`
- `openpyxl==3.1.5`
- `gunicorn==22.0.0`
- `python-dotenv==1.0.1`
- `psycopg[binary]==3.3.9`
- `PyJWT[crypto]==2.15.1`

### Frontend Dependencies (`frontend/package.json`)
All frontend dependencies use caret (`^`) semver ranges (not pinned to exact patch versions):
- **Runtime (`dependencies`):** `@radix-ui/react-dialog` (`^1.1.23`), `@radix-ui/react-dropdown-menu` (`^2.1.24`), `@radix-ui/react-label` (`^2.1.15`), `@radix-ui/react-select` (`^2.3.7`), `@radix-ui/react-separator` (`^1.1.15`), `@radix-ui/react-slot` (`^1.3.3`), `@radix-ui/react-tabs` (`^1.1.21`), `@radix-ui/react-tooltip` (`^1.2.16`), `@supabase/supabase-js` (`^2.119.2`), `@tailwindcss/vite` (`^4.3.3`), `class-variance-authority` (`^0.7.1`), `clsx` (`^2.1.1`), `cn` (`^0.5.0`), `lucide-react` (`^1.46.0`), `motion` (`^14.4.0`), `radix-ui` (`^1.8.1`), `react` (`^19.2.8`), `react-dom` (`^19.2.8`), `react-router` (`^8.4.0`), `tailwind-merge` (`^3.7.0`), `tailwindcss` (`^4.3.3`), `tw-animate-css` (`^1.4.0`), `vaul` (`^1.1.2`).
- **Dev (`devDependencies`):** `@babel/core` (`^7.29.7`), `@eslint/js` (`^10.0.1`), `@rolldown/plugin-babel` (`^0.2.3`), `@types/react` (`^19.2.18`), `@types/react-dom` (`^19.2.7`), `@vitejs/plugin-react` (`^6.1.1`), `babel-plugin-react-compiler` (`^1.0.0`), `eslint` (`^10.10.0`), `eslint-plugin-react-hooks` (`^7.1.1`), `eslint-plugin-react-refresh` (`^0.5.6`), `globals` (`^17.12.0`), `jsdom` (`^30.1.1`), `vite` (`^8.3.0`), `vitest` (`^5.0.2`).

### Flask Initialization, SQLite Configuration & `Procfile`
- **Flask Initialization (`backend/app.py`):**
  - `app = Flask(__name__, instance_path=os.path.join(_BACKEND_DIR, "instance"))` (line 36).
  - Loads `.env` via `python-dotenv` (lines 14–20).
  - `_normalize_database_url()` (lines 55–61) rewrites `postgres://` and `postgresql://` to `postgresql+psycopg://` for psycopg v3.
  - Defaults `DATABASE_URL` to `sqlite:///timetable.db` (resolving to `backend/instance/timetable.db`).
  - When `_db_url.startswith("postgresql")`, sets `SQLALCHEMY_ENGINE_OPTIONS = {"pool_pre_ping": True, "pool_recycle": 300}` (lines 66–70).
  - **SQLite configuration:** No `WAL` mode (`PRAGMA journal_mode=WAL`), no `busy_timeout`, and no custom SQLite connection pooling options are configured.
  - `init_db(app)` runs `db.create_all()` and seeds a default `Config` row if empty (lines 435–441 of `backend/models.py`).
  - `init_admin_from_env()` (lines 87–118) creates an `AdminUser` from `ADMIN_USERNAME` (default `"admin"`) and `ADMIN_PASSWORD` (or a generated random password printed to stdout) if `AdminUser.query.count() == 0`.
- **Server Execution (`Procfile`):**
  - `web: gunicorn backend.app:app --bind 0.0.0.0:$PORT --workers 2 --timeout 90`
  - Uses 2 sync worker processes, 1 thread per worker (default), and a 90-second request timeout.
- **Frontend Dev Proxy (`frontend/vite.config.js`):**
  - Proxies `/api` to `http://127.0.0.1:5050` with `changeOrigin: true` during local development.

### `backend/instance/timetable.db` Inspection
Row counts in `backend/instance/timetable.db` indicate **demo/seed data only** (no scheduled classes, no specializations, no locked blocks, 1 admin user):
- `admin_user`: 1
- `config`: 1
- `enrollment`: 4
- `faculty`: 19
- `faculty_preference`: 0
- `lab_group`: 8
- `locked_block`: 0
- `program`: 4
- `room`: 12
- `scheduled_class`: 0
- `schema_migrations`: 4
- `section`: 4
- `specialization`: 0
- `specialization_membership`: 0
- `specialization_slot`: 0
- `subject`: 46
- `teaching_assignment`: 58

---

## 2. Database Schema & PostgreSQL Migration Readiness

### Database Tables (`backend/models.py`)
1. **`config`** (`Config`, lines 12–28): Singleton settings. PK: `id`. Columns: `session_name`, `max_section_size`, `max_lab_group_size`, `working_days`, `periods` (pipe-delimited), `break_after_periods`, `max_consecutive_teaching`.
2. **`room`** (`Room`, lines 31–36): PK: `id`. Unique: `name`. Columns: `room_type`, `capacity`, `equipment_count`.
3. **`faculty`** (`Faculty`, lines 39–55): PK: `id`. Columns: `name`, `department`, `faculty_type`, `weekly_max_hours`, `unavailable_slots` (comma-separated `"Day:Period"`).
4. **`program`** (`Program`, lines 58–61): PK: `id`. Columns: `name`, `department`.
5. **`enrollment`** (`Enrollment`, lines 64–71): PK: `id`. FK: `program_id -> program.id`. Columns: `year_label`, `total_students`.
6. **`section`** (`Section`, lines 74–86): PK: `id`. FKs: `enrollment_id -> enrollment.id`, `preferred_theory_room_id -> room.id` (nullable). Columns: `name`, `student_count`.
7. **`lab_group`** (`LabGroup`, lines 89–96): PK: `id`. FK: `section_id -> section.id`. Columns: `name`, `student_count`.
8. **`subject`** (`Subject`, lines 99–109): PK: `id`. FK: `enrollment_id -> enrollment.id`. Columns: `code`, `name`, `credits`, `theory_hours_per_week`, `practical_hours_per_week`, `practical_block_length`.
9. **`teaching_assignment`** (`TeachingAssignment`, lines 112–176): PK: `id`. FKs: `faculty_id -> faculty.id`, `subject_id -> subject.id`, `section_id -> section.id` (nullable), `lab_group_id -> lab_group.id` (nullable), `specialization_id -> specialization.id` (nullable, indexed via `ix_teaching_assignment_specialization` in `6f_specializations.py`). Columns: `session_type`, `periods_per_week`, `block_length`, `version`, `updated_by` (`Uuid(as_uuid=False)`).
10. **`scheduled_class`** (`ScheduledClass`, lines 179–199): PK: `id`. FKs: `assignment_id -> teaching_assignment.id`, `room_id -> room.id`, `slot_id -> specialization_slot.id` (nullable), `locked_block_id -> locked_block.id` (nullable). Columns: `day`, `start_period`, `length`, `run_id`, `is_locked`, `version`, `updated_by` (`Uuid(as_uuid=False)`).
11. **`specialization`** (`Specialization`, lines 210–239): PK: `id`. FK: `enrollment_id -> enrollment.id`. Unique: `uq_specialization_name_enrollment(name, enrollment_id)`. Relationships: `memberships` (`cascade="all, delete-orphan"`), `slots` (`cascade="all, delete-orphan"`).
12. **`specialization_membership`** (`SpecializationMembership`, lines 242–258): PK: `id`. FKs: `specialization_id -> specialization.id`, `section_id -> section.id`. Unique: `uq_spec_membership_spec_section(specialization_id, section_id)`. Check: `student_count > 0`.
13. **`specialization_slot`** (`SpecializationSlot`, lines 261–277): PK: `id`. FK: `specialization_id -> specialization.id`. Columns: `day`, `start_period`, `length`, `version`, `updated_by` (`Uuid(as_uuid=False)`).
14. **`locked_block`** (`LockedBlock`, lines 280–318): PK: `id`. FKs: `assignment_id -> teaching_assignment.id` (nullable), `subject_id -> subject.id`, `faculty_id -> faculty.id`, `section_id -> section.id` (nullable), `lab_group_id -> lab_group.id` (nullable), `room_id -> room.id` (nullable). Columns: `kind`, `day`, `start_period`, `length`, `room_locked`, `department`, `is_external`, `note`, `version`, `updated_by`.
15. **`faculty_preference`** (`FacultyPreference`, lines 321–349): PK: `id`. FKs: `faculty_id -> faculty.id`, `subject_id -> subject.id` (nullable), `section_id -> section.id` (nullable). Check: `weight >= 1 AND weight <= 10`. Columns: `kind`, `days`, `start_period`, `end_period`, `weight`, `is_hard`, `enabled`.
16. **`admin_user`** (`AdminUser`, lines 352–383): PK: `id`. Unique: `username`. Columns: `password_hash`.
17. **`user_profiles`** (`UserProfile`, lines 386–411): PK: `id` (`Uuid(as_uuid=False)`). Unique: `email`. Check: `role IN ('admin', 'coordinator', 'viewer')`. Columns: `full_name`, `role`, `is_active`, `created_at`, `updated_at`.
18. **`solver_runs`** (`SolverRun`, lines 414–432): PK: `id`. Check: `status IN ('queued', 'running', 'completed', 'failed')`. Columns: `started_by` (`Uuid(as_uuid=False)`), `started_at`, `finished_at`, `error_message`.
19. **`schema_migrations`** (created by `backend/migrate.py`): PK: `revision` (`VARCHAR(80)`), `applied_at` (`VARCHAR(40)`).

### SQLite-Specific Constructs & PostgreSQL Readiness
- **Migrations (`backend/migrate.py` & `backend/migrations/versions/_helpers.py`):**
  - `_helpers.py` supports both raw `sqlite3.Connection` and SQLAlchemy `Connection`. It isolates `PRAGMA table_info(...)` and `SELECT name FROM sqlite_master` behind `is_sqlite_conn(conn)` checks, falling back to `sqlalchemy.inspect(conn)` for PostgreSQL.
  - `adapt_ddl()` translates `INTEGER NOT NULL PRIMARY KEY` to `INTEGER GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY` on PostgreSQL.
- **Audit CLI (`backend/audit/checks.py` & `backend/audit/report.py`):**
  - Directly imports `sqlite3` and executes `sqlite3.connect(f"file:{abs_path}?mode=ro", uri=True)`, `PRAGMA table_info(...)`, and `SELECT name FROM sqlite_master` (lines 4, 37, 41, 51, etc.). This offline audit CLI only works on SQLite files, not PostgreSQL.

### Migration Test Coverage (`6e_locked_assignment.py` & `6f_specializations.py`)
- Both migrations have dedicated unit tests: `backend/tests/test_migration_6e.py` and `backend/tests/test_migration_6f.py`.
- They are also tested in `test_locked_blocks_6e.py`, `test_specializations_6f.py`, `test_migration_6j.py`, and `test_production_safety_6v.py`.

---

## 3. CSV Loadsheet & Room Import Behavior (Critical)

### Merge vs. Replace (`backend/csv_import.py`)
- **Rooms (`import_rooms_csv`, lines 18–46):** **Upsert by `name`**. Matches existing `Room` by normalized `name` and updates `room_type`, `capacity`, and `equipment_count` in place; creates new rooms if not found. Existing rooms not in the CSV are untouched. There is no replace/wipe toggle.
- **Workload (`import_workload_csv`, lines 49–186):** **Append / skip-duplicates**. Looks up `Program`, `Enrollment`, `Section`, `LabGroup`, `Subject`, `Faculty`, and `TeachingAssignment` by natural keys; creates only missing records and skips existing ones. It does not overwrite existing records or wipe data, and there is no mode toggle.

### Stale Data Impact & Auto-Generation
- Uploading a rooms or workload CSV **does not** clear, invalidate, or modify existing `ScheduledClass` or `LockedBlock` rows.
- Uploading a CSV **does not** trigger `scheduler.py` automatically; timetable generation is strictly a separate manual step (`POST /api/schedule/run`).

### Validation & Safety (`backend/csv_import.py`, `backend/routes/import_export.py`)
- **File Presence:** `api_import_rooms` and `api_import_workload` return `422` if `file` is missing or empty. No explicit file size limit is enforced in Python (subject to Flask/Gunicorn defaults).
- **Row-Level Validation:** Invalid rows (missing required columns, invalid `room_type`/`session_type`, `block_length > periods_per_week`, non-integer counts, or invalid room names via `normalize_room_name`) are skipped and recorded in `errors` (`"Row N: ..."`), while valid rows in the same CSV are committed (`db.session.commit()` at the end of the loop).

---

## 4. Timetable Generation Engine: All Constraints, Rules & Weights (Critical)

The solver lives in `backend/solver/` (`variables.py`, `hard_constraints.py`, `soft_objectives.py`, `runner.py`), re-exported by `backend/scheduler.py`.

### Time Grid & Structure (`backend/models.py` `Config`)
- **Days:** `Config.working_days` (default `"Mon,Tue,Wed,Thu,Fri,Sat"`).
- **Periods:** `Config.periods` (default 7 periods: `"09:00-10:00|...|15:00-16:00"`).
- **Break/Lunch:** `Config.break_after_periods` (default `3`, i.e., after period index 2, between period 2 and 3). Multi-period blocks (e.g., 2-hour labs) cannot span across `break_after_periods`.
- **Max Consecutive Teaching:** `Config.max_consecutive_teaching` (default `3`).

### Hard Constraints (`backend/solver/hard_constraints.py`, `runner.py`)
- **Exactly-once placement:** Every expanded session (`s_idx`) must be assigned to exactly one `(day, start, room_id)` option.
- **Room compatibility:** `compatible_rooms()` matches `room_type` (`theory` vs `lab`) and capacity (`room.capacity >= group_size`, and for labs `equipment_count >= group_size` if set).
- **No room/faculty/student-group clashes:** Disjoint occupancy per `(day, period)` for rooms, faculty, sections, lab groups, and specialization section unions (including pre-solve `LockedBlock` occupancy).
- **Faculty unavailability:** Periods in `Faculty.unavailable_slots` are excluded from `valid_starts()`.
- **Max consecutive teaching:** Sliding window over `max_consecutive_teaching + 1` consecutive periods per faculty per day.
- **Locked blocks (`6e`):** `LockedBlock` rows enter as fixed pre-solve occupancy; their periods are subtracted from `TeachingAssignment` demand via `_residual_assignments()`.
- **Specializations (`6f`):** Cohort sessions share the same `(day, start_period)` across all member assignments and block all participating sections (`spec_section_union`).

### Soft Constraints & Objective Function (`backend/solver/soft_objectives.py`)
- Objective: `model.Minimize(sum(objective_terms))` (line 138).
- **Primary objective (time-compactness):** `start * time_scale`, where `time_scale` is `num_sessions + 1` (room-only) or `2 * num_sessions + 1` (when faculty preferences are active). This guarantees 1 period earlier strictly outweighs all secondary penalties combined.
- **Secondary penalties (weight `1` each):**
  - `preferred_room_penalty()`: `0` if theory session uses `Section.preferred_theory_room_id`, `1` if it uses a different room.
  - `faculty_time_penalty()`: `0` or `1` per `FacultyPreference` (`TIME_WINDOW`, `DAY_OFF_PREFERENCE`, etc.).

### Solver Execution & Scalability (`backend/solver/runner.py`, `backend/routes/timetable.py`)
- **CP-SAT Parameters (`runner.py` lines 405–407):**
  - `solver.parameters.max_time_in_seconds = time_limit_seconds`
  - `solver.parameters.num_search_workers = max(1, min(max_workers, os.cpu_count() or 1))` where `SOLVER_MAX_WORKERS` defaults to `"2"`.
  - No explicit `random_seed` is set.
- **Execution Model:** Runs **synchronously** inside the `POST /api/schedule/run` HTTP request (subject to Gunicorn's 90s timeout).
- **Concurrency Lock & Status:** `POST /api/schedule/run` checks `SolverRun` for any `queued`/`running` record newer than 5 minutes; if found, returns `409 Conflict` (`SOLVER_BUSY`). `GET /api/schedule/status` returns `{active, run}` from the latest `SolverRun`.
- **Infeasible / Unknown:** Returns `"INFEASIBLE"` or `"UNKNOWN"` without modifying existing `ScheduledClass` rows.

---

## 5. Post-Solve Editing, Auditing & Concurrency

### Manual Edits, Swaps & Reassignments
- **`backend/manual_edits.py`:** Validates room compatibility, faculty/room/section/lab-group overlaps, and locked-block immutability. Hard constraint violations block the move; soft issues (e.g., preferred room mismatch) return warnings.
- **`backend/faculty_swaps.py` & `backend/faculty_reassignment.py`:** Check faculty availability, overlaps, and `weekly_max_hours` / consecutive teaching limits.
- **Optimistic Locking:** `ScheduledClass`, `TeachingAssignment`, `LockedBlock`, and `SpecializationSlot` carry `version` (default `1`) and `updated_by` (`Uuid`). Routes pass `expected_version` and raise `StaleVersionError` -> `409 Conflict` (`backend/routes/common.py` lines 45–53) if another user modified the row concurrently.

### `backend/audit_schedule.py`
- Facade for `backend/audit/` (`audit_snapshot`, `audit_locked_blocks`, `audit_specializations`, `check_required_schema`, `report_6c_footprint`, `report_6e_footprint`, `run_audit`). Checks schema integrity, room/faculty/section overlaps, locked-block consistency, and specialization slot synchronization.

---

## 6. Authentication, Authorization & Security Posture

### Authentication (`backend/auth.py`, `backend/app.py`)
- **Dual/Transition Auth:**
  - `backend/auth.py` verifies **Supabase Auth JWTs** (`Authorization: Bearer <token>`) using asymmetric JWKS (`ES256`, `RS256`, `EdDSA`) fetched from `SUPABASE_URL/auth/v1/.well-known/jwks.json` (cached 300s) and resolves `UserProfile` by `sub` (rejecting `is_active=False` with `403`).
  - `backend/app.py` also initializes `Flask-Login` with `AdminUser` (Werkzeug `generate_password_hash` / `check_password_hash`) and `SECRET_KEY` (falling back to `secrets.token_hex(32)` if unset).
- **RBAC:** `@require_role("admin" | "coordinator" | "viewer")` in `backend/auth.py` enforces role-based access control across API endpoints.
- **CORS (`backend/app.py` lines 139–153):** Configured via `CORS_ORIGINS` env var; sets `Access-Control-Allow-Credentials: true` for matching origins.

---

## 7. API Surface, Frontend State & Codebase Hygiene

### API Surface (`backend/routes/`)
Blueprints registered under `/api`:
- `auth.py`: Login, current user, user profile/invite management.
- `config.py`: `GET/PUT /api/config`.
- `faculty.py`: Faculty CRUD, unavailability, preferences.
- `academic.py`: Programs, enrollments, sections, lab groups, subjects, rooms, teaching assignments, faculty swaps/reassignments.
- `locked_blocks.py`: LockedBlock CRUD.
- `specializations.py`: Specialization, membership, and slot CRUD.
- `timetable.py`: `GET /api/schedule/status`, `POST /api/schedule/run`, timetable views, manual cell moves/edits.
- `import_export.py`: `POST /api/import/rooms`, `POST /api/import/workload`.

### Unused Frontend Files Check
- `frontend/src/components/gooey-input-demo.jsx`: **Not referenced** anywhere in `frontend/src/`.
- `frontend/src/components/layout/placeholder.jsx`: **Not referenced** anywhere in `frontend/src/`.
- `frontend/src/components/timetable/.gitkeep`: **Not referenced** anywhere in `frontend/src/`.

---

## 8. Live Test & Build Verification (Read-Only)

- **Frontend (`cd frontend && npm run lint && npm test -- --run && npm run build`):**
  - `npm run lint`: **Passed** (0 errors, 6 `react-refresh/only-export-components` warnings).
  - `npm test -- --run`: **Passed** (13 test files, 165 tests passed).
  - `npm run build`: **Passed** (2573 modules transformed, built in 45.55s; chunk size warning on `dist/assets/index-Ceg5zqOJ.js` at 996.25 kB).
- **Backend (`cd backend && .venv/bin/pytest -q`):**
  - **Passed:** `649 passed, 1 skipped, 2281 warnings, 10 subtests passed in 257.47s (0:04:17)` (warnings are SQLAlchemy 2.0 `LegacyAPIWarning: The Query.get() method is considered legacy`).
