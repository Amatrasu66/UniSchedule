# UniSchedule — Architecture & Internals

## Architecture

```text
Browser Client
   │
   ▼
React 19 Frontend (frontend/)
   ├── Single-Page Application (React Router 8, React Compiler)
   ├── Design System (Tailwind CSS v4, shadcn/ui, Radix Primitives, Lucide)
   ├── Universal Search Modal (Cmd/Ctrl+K across entities)
   ├── Cross-Surface Propagation & Invalidation System
   │
   │  same-origin /api/* requests (session cookies, no JWT)
   │  same-origin /export/* and /import/sample/* file downloads
   ▼
Flask 3.0 Backend (backend/app.py, served as backend.app:app)
   ├── Unified Error Contract (backend/errors.py)
   ├── JSON REST API Blueprint (backend/api_routes.py)
   ├── File Export Engine (backend/export.py, openpyxl)
   ├── CSV Ingestion Pipeline (backend/csv_import.py)
   ├── React SPA Production Serving (frontend/dist/ with 405 preservation)
   │
   ├── Core Domain Services:
   │   ├── Manual Class Moves (backend/manual_edits.py)
   │   ├── Faculty Reassignment & Swaps (backend/faculty_reassignment.py, faculty_swaps.py)
   │   ├── Locked Blocks (backend/locked_blocks.py)
   │   ├── Specializations (backend/specializations.py)
   │   ├── Faculty Preferences (backend/faculty_preferences.py)
   │   └── In-Memory Schedule Validator (backend/schedule_validator.py, schedule_rules.py)
   │
   ├── Solver Engine:
   │   └── Google OR-Tools CP-SAT (backend/scheduler.py)
   │
   └── Data & Storage Layer:
       ├── SQLAlchemy 3.1 ORM (backend/models.py)
       ├── Supabase PostgreSQL (via DATABASE_URL)
       ├── Linear Migration Runner (backend/migrate.py, 6c → 6e → 6f → 6j)
       └── PostgreSQL Backup Helper (backend/backup.py via pg_dump)
```

In production, UniSchedule operates as a single-origin deployment served by Gunicorn: Flask serves the compiled React production bundle (`frontend/dist/`) with an SPA fallback while maintaining dedicated handling for `/api/*` routes and download endpoints.

---

## Project Structure

```text
timetable-V3/
├── backend/
│   ├── app.py                   Flask application factory, auth setup, export/import download routes,
│   │                            React production SPA catch-all serving
│   ├── api_routes.py            RESTful JSON API (/api/*) with unified error handling
│   ├── scheduler.py             Google OR-Tools CP-SAT scheduling engine (solver, constraints, objectives)
│   ├── schedule_validator.py    In-memory candidate validator for manual moves and edits
│   ├── schedule_rules.py        Constraint definition rules, failure categories, and audit checks
│   ├── manual_edits.py          Atomic scheduled class moves with dry-run candidate validation
│   ├── faculty_reassignment.py  Single-assignment faculty reassignment service with dry-run checks
│   ├── faculty_swaps.py         Two-assignment atomic faculty exchange service with rollback safety
│   ├── locked_blocks.py         Interdepartment locked blocks lifecycle, validation, and solver demand deduction
│   ├── specializations.py       Cross-section elective cohorts, slot synchronization, and headcount validation
│   ├── faculty_preferences.py   Faculty soft scheduling preferences (TIME_WINDOW, DAY_OFF, SUBJECT_AFFINITY)
│   ├── models.py                SQLAlchemy database models (Config, Room, Faculty, Program, Enrollment,
│   │                            Section, LabGroup, Subject, TeachingAssignment, ScheduledClass,
│   │                            Specialization, SpecializationMembership, SpecializationSlot,
│   │                            LockedBlock, FacultyPreference, AdminUser)
│   ├── errors.py                Phase 6Q unified API error contract, sanitization, and error response builder
│   ├── helpers.py               Shared timetable helpers (query filters, section splitting, grid formatters)
│   ├── validators.py            Entity input normalizers (room name normalization, input cleansing)
│   ├── csv_import.py            Transactional CSV import pipeline for rooms and workload
│   ├── export.py                Timetable grid builders for Excel (.xlsx), CSV, and printable HTML
│   ├── backup.py                PostgreSQL backup utility (`pg_dump` against `DATABASE_URL`)
│   ├── migrate.py               Versioned migration runner with dry-run inspection and safety guards
│   ├── migrations/              Linear database migrations:
│   │   ├── versions/
│   │   │   ├── 6c_additive_schema.py      Locked blocks & preferences columns
│   │   │   ├── 6e_locked_assignment.py    Assignment linkage on locked blocks
│   │   │   ├── 6f_specializations.py      Specialization cohorts and slot tracking
│   │   │   └── 6j_faculty_preferences.py  Faculty preference weights and constraints
│   │   └── _helpers.py                    Safe schema introspection and alter table helpers
│   ├── audit_schedule.py        Standalone read-only CLI tool verifying schedule against all constraints
│   ├── seed_demo.py             Demo database populator using sample CSV datasets
│   ├── requirements.txt         Pinned Python dependencies
│   ├── sample_data/             Sample CSV datasets (rooms_sample.csv, workload_sample.csv)
│   └── tests/                   Pytest test suite (automated tests across isolated in-memory/temp DBs)
│
├── frontend/
│   ├── src/
│   │   ├── app/                 router.jsx (React Router configuration), auth.jsx (RequireAuth), providers.jsx
│   │   ├── components/
│   │   │   ├── dashboard/       StatCard and dashboard metric widgets
│   │   │   ├── feedback/        Toast notifications, loading skeletons, error alerts, empty states,
│   │   │   │                    mutation failure presentations
│   │   │   ├── layout/          AppShell, Page container, Panel with institutional left-rule accents
│   │   │   ├── navigation/      Collapsible shadcn Sidebar, UniversalSearchModal (Cmd/Ctrl+K), nav-config
│   │   │   ├── timetable/       TimetableGrid, TimetableClassBlock, TimetableLegend, timetable-helpers
│   │   │   └── ui/              shadcn/ui primitives (Button, Dialog, Dropdown, Input, Select, Table, Drawer, etc.)
│   │   ├── hooks/               useApi (cancellable fetch), useAuth, useMutation, useToast, useMediaQuery
│   │   ├── lib/                 failures.js (error normalization), invalidation.js (domain cache invalidation),
│   │   │                        propagation.js (cross-surface events), utils.js (cn helper)
│   │   ├── pages/               Page views:
│   │   │   ├── Account/         Admin password change (/account/change-password)
│   │   │   ├── Assignments/     Teaching assignments management (/assignments)
│   │   │   ├── Config/          Institution settings & period config (/config)
│   │   │   ├── Dashboard/       Executive overview and session summary (/)
│   │   │   ├── Enrollments/     Enrollment cohorts & sections (/enrollments, /enrollments/:eid/sections)
│   │   │   ├── Faculty/         Faculty directory, availability grid, soft preferences
│   │   │   │                    (/faculty, /faculty/:fid/availability, /faculty/:fid/preferences)
│   │   │   ├── FreeFaculty/     Who's Free hour-by-hour matrix (/timetable/free)
│   │   │   ├── Import/          CSV bulk upload & sample downloads (/import)
│   │   │   ├── LockedBlocks/    Interdepartment locked blocks manager (/timetable/locked-blocks)
│   │   │   ├── Login/           Session-cookie sign-in (/login)
│   │   │   ├── Overview/        Institution workload and student group matrix (/overview)
│   │   │   ├── Programs/        Academic degree programs (/programs)
│   │   │   ├── Rooms/           Room management (/rooms)
│   │   │   ├── Specializations/ Multi-section elective cohorts (/enrollments/:eid/specializations)
│   │   │   ├── Subjects/        Course catalog (/subjects)
│   │   │   └── Timetable/       Timetable viewer (/timetable, /timetable/:view/:id) and
│   │   │                        Interactive Timetable Editor (/timetable/editor)
│   │   ├── services/api/        Centralized fetch client (client.js) and domain API services
│   │   ├── index.css            Tailwind CSS v4 theme, institutional tokens, and color definitions
│   │   ├── main.jsx             Application entry point
│   │   └── App.jsx              Root router provider
│   ├── package.json             Frontend dependencies and scripts
│   ├── vite.config.js           Vite 8 config with Tailwind v4, React Compiler, and /api dev proxy
│   ├── vitest.config.js         Vitest configuration for unit and integration testing
│   └── components.json          shadcn/ui configuration
│
├── Procfile                     Gunicorn production entrypoint (web: gunicorn backend.app:app)
├── .env.example                 Documented environment variables template
└── README.md                    System documentation
```

---

## Scheduling Engine & Constraints

The scheduling engine (`backend/scheduler.py`) compiles curriculum requirements into an integer programming problem solved with **Google OR-Tools CP-SAT**.

### Hard Constraints

All schedules generated by the solver strictly adhere to the following physical and institutional invariants:

1. **Room Compatibility & Capacity**:
   - Theory classes must be assigned to theory rooms with capacity $\ge$ student group size.
   - Practical / lab sessions must be assigned to lab rooms with capacity $\ge$ lab group size and required equipment counts.
2. **Double-Booking Prevention**:
   - A room can host at most one class in any given period.
   - A faculty member can teach at most one class in any given period.
   - A student group (section or lab group) can attend at most one class in any given period.
3. **Lab / Theory Hierarchy**:
   - Sub-groups of a section (e.g., `BCA-1-A-G1`) cannot be scheduled in a lab session while their parent section (`BCA-1-A`) is attending a theory lecture.
   - Parallel lab groups of the same section may run concurrently in separate lab rooms.
4. **Lunch Break Integrity**:
   - Multi-period session blocks (e.g., 2-period lab blocks) cannot span across the configured lunch break period.
5. **Faculty Availability**:
   - Classes are never placed in periods marked as unavailable on the faculty member's availability grid.
6. **Maximum Consecutive Teaching**:
   - Faculty members cannot be scheduled for more than `max_consecutive_teaching` back-to-back periods without a break.
7. **HN1 Rule (High-Workload Theory Spacing)**:
   - A student section may have **at most two consecutive theory periods** in any contiguous teaching-period segment of a day. Practical lab sessions, free periods, and the lunch break reset the theory streak.
8. **Interdepartment Locked Blocks**:
   - Sessions marked as locked (e.g., external faculty teaching common subjects) enter the solver as immutable pre-solve occupancy, deducting directly from assignment demand.
9. **Specialization Synchronized Cohorts (HN3)**:
   - Specialization sessions within the same cohort share identical time slots (`day`, `start_period`, `length`) across different rooms/faculty while conservatively blocking all originating parent sections.

### Soft Objective Hierarchy

When multiple conflict-free solutions exist, OR-Tools optimizes a strictly hierarchical weighted cost function (Phase 6S):

$$\text{Total Cost} = W_{\text{compact}} \cdot \text{Cost}_{\text{start\_periods}} + W_{\text{room}} \cdot \text{Cost}_{\text{room\_mismatch}} + W_{\text{faculty}} \cdot \text{Cost}_{\text{faculty\_prefs}}$$

- **Tier 1 — Schedule Compactness (Dominant)**: Minimizes late-day class placements, prioritizing morning/mid-day periods to eliminate dead gaps and compact student schedules.
- **Tier 2 — Section Home-Room Preference (Subordinate)**: Rewards scheduling theory classes in the section's preferred theory room (`preferred_theory_room_id`). Never overrides compactness.
- **Tier 3 — Faculty Scheduling Preferences (Lowest)**: Soft rewards and penalties (weights 1–10) based on configured faculty preferences:
  - `TIME_WINDOW`: Encourages scheduling classes within a faculty member's preferred daily time window.
  - `DAY_OFF_PREFERENCE`: Encourages keeping a preferred day free of classes.
  - `SUBJECT_AFFINITY`: Soft preference for specific section/subject pairings.

### Solver Status Semantics

The generation endpoint (`POST /api/schedule/run`) implements rigorous solver status semantics (Phase 6T):

| Solver Status | HTTP Status | Response Payload | Invalidation / Rollback Behavior |
| :--- | :--- | :--- | :--- |
| `OPTIMAL` | `200 OK` | `{ok: true, status: "OPTIMAL", placements: N, run_id: "..."}` | Existing unlocked classes atomically replaced; timetable cache invalidated. |
| `FEASIBLE` | `200 OK` | `{ok: true, status: "FEASIBLE", placements: N, run_id: "..."}` | Feasible solution accepted within time limit; existing unlocked classes replaced. |
| `INFEASIBLE` | `422 Unprocessable` | `{ok: false, code: "SCHEDULING_INFEASIBLE", details: {locked_block_ids: [...]}}` | Solver proved no schedule can satisfy all hard rules. **Previous schedule is preserved untouched.** |
| `UNKNOWN` | `422 Unprocessable` | `{ok: false, code: "SCHEDULING_FAILED", details: {timeout: true, status: "UNKNOWN"}}` | Solver reached time limit without finding a solution. **Previous schedule is preserved untouched.** |
| `MODEL_INVALID` | `500 Server Error` | `{ok: false, code: "INTERNAL_ERROR", details: {reason: "..."}}` | Model specification error. Internal diagnostics logged; safe message returned to user. |

---

## Backend Services & Core Modules

### Manual Edits & Move Validation

The manual editing engine (`backend/manual_edits.py`) enables atomic relocation of individual scheduled classes without re-running the solver:

- **Dry-Run Validation (`POST /api/schedule/classes/<cid>/validate-move`)**: Evaluates a candidate move (`day`, `start_period`, `room_id`) against in-memory snapshots (`backend/schedule_validator.py`) without database mutation. Verifies room availability, capacity, type, faculty double-booking, faculty availability, section/group collisions, break integrity, and HN1 theory streak limits.
- **Atomic Execution (`POST /api/schedule/classes/<cid>/move`)**: Performs the validated move within a database transaction. If any constraint check fails, the transaction rolls back completely.
- Locked classes (`is_locked=True`) cannot be moved.

### Faculty Reassignments & Swaps

Faculty allocation management (`backend/faculty_reassignment.py`, `backend/faculty_swaps.py`) allows administrative adjustments to existing teaching assignments:

- **Reassignment (`/api/assignments/<aid>/validate-reassign` & `/api/assignments/<aid>/reassign`)**: Replaces an assignment's faculty member with a new instructor. Validates weekly workload caps, availability for all currently placed classes, and double-booking conflicts.
- **Faculty Swaps (`/api/assignments/validate-swap` & `/api/assignments/swap`)**: Atomically exchanges faculty between two assignments. Ensures neither instructor is double-booked across the combined scheduled sessions and respects weekly workload maximums.

### Interdepartment Locked Blocks

The locked blocks module (`backend/locked_blocks.py`) manages fixed scheduling commitments (e.g., classes taught by visiting faculty or external departments):

- Locked blocks specify `day`, `start_period`, `length`, `subject`, `faculty`, and optional `room`.
- They automatically link to their underlying `TeachingAssignment` (Phase 6E) to deduct demand before the solver runs.
- During solver generation, locked placements are preserved in place. During regeneration, locked rows are never cleared or relocated.

### Specialization Cohorts

The specializations module (`backend/specializations.py`) coordinates elective groupings across multiple sections (e.g., students from Sections A, B, and C taking "Cyber Security" or "Data Science"):

- Groups students by section headcount (`SpecializationMembership`) without tracking individual student records.
- Verifies that section membership quotas do not exceed total section size.
- Generates synchronized `SpecializationSlot` entries ensuring all parallel specialization options run at the exact same periods.

### Audit & Verification System

UniSchedule includes a standalone, read-only schedule audit utility (`backend/audit_schedule.py`):

```bash
python -m backend.audit_schedule
```

The audit tool connects to `DATABASE_URL` in a `READ ONLY` PostgreSQL transaction (or `--db <path.db>` in offline SQLite mode=ro for tests), guaranteeing no schema mutations or admin creation, and verifies:
- Room occupancy and capacity compliance
- Faculty availability and double-booking checks
- Section and lab group isolation
- Lunch break spanning violations
- Faculty consecutive teaching run compliance
- HN1 rule compliance (max 2 consecutive theory periods)
- Specialization slot synchronization and capacity bounds

---

## Frontend Architecture & Features

The frontend is a modern single-page application built with **React 19**, **Vite**, and **Tailwind CSS v4** utilizing the **React Compiler**.

### Navigation & Universal Search

- **Responsive AppShell**: Desktop view features a 246px collapsible sidebar with route indicators and badge counts. Mobile view provides a touch-friendly off-canvas drawer.
- **Universal Search Modal (Cmd/Ctrl+K)**: Instant keyboard-driven global search across sections, faculty members, rooms, subjects, and programs with direct navigation to corresponding timetable views.

### State Propagation & Cache Invalidation

To maintain synchronized UI state across multiple views without full page reloads, the frontend employs a structured propagation and invalidation system (Phase 6P):

- **Event Bus (`frontend/src/lib/propagation.js`)**: Mutations emit domain events (`MOVE`, `SWAP`, `REASSIGN`, `CONFIG_CHANGE`, `SCHEDULE_RUN`).
- **Domain Invalidation Matrix (`frontend/src/lib/invalidation.js`)**: Maps mutation events to specific query keys. For instance, a manual class move invalidates timetable views, the editor grid, and the Who's Free matrix, while preserving cached faculty directory and room configurations.
- **`useApi` Hook (`frontend/src/hooks/use-api.js`)**: GET-on-mount fetch hook with built-in `AbortController` cancellation, declarative invalidation listeners, and automatic retry handling.

### Implemented Routes & Pages

All routes are fully implemented and connected to real backend data:

- `/login` — Session-cookie authentication with `?next=` deep-link redirection
- `/` — Institutional Dashboard with quick metrics and generation shortcuts
- `/config` — System configuration (working days, period schedule, lunch break, teaching limits)
- `/rooms` — Room catalog with type, capacity, and equipment editing
- `/faculty` — Faculty directory with contact hours and links to availability
- `/faculty/:fid/availability` — Interactive day $\times$ period availability matrix
- `/faculty/:fid/preferences` — Faculty soft scheduling preferences (`TIME_WINDOW`, `DAY_OFF`)
- `/programs` — Academic degree programs
- `/enrollments` — Student cohorts and enrollments
- `/enrollments/:eid/sections` — Section breakdown with preferred theory room assignment
- `/enrollments/:eid/specializations` — Elective/specialization cohort management
- `/enrollments/:eid/specializations/:sid` — Specialization detail with section quota allocations
- `/subjects` — Course catalog (credits, contact hours, block sizes)
- `/assignments` — Teaching assignments with inline faculty reassignment and swap triggers
- `/import` — Drag-and-drop CSV upload for rooms and workload with sample templates
- `/overview` — Institutional workload distribution and student group matrix
- `/timetable` — Multi-view timetable viewer (Section, Faculty, Room) with parallel lanes
- `/timetable/editor` — Interactive Timetable Editor with dry-run move validation and atomic execution
- `/timetable/locked-blocks` — Interdepartment locked blocks configuration
- `/timetable/free` — Who's Free matrix for faculty availability
- `/account/change-password` — Administrator password update

### Design System & Palette

The user interface uses custom design tokens reflecting an institutional aesthetic:

| Token | Hex Code | Role |
| :--- | :--- | :--- |
| **Ink** | `#16233F` | Deep navy primary brand, sidebar background, dark accents |
| **Brass** | `#B8873A` | Warm gold accent, primary action buttons, highlights |
| **Steel** | `#3E6B96` | Slate blue, theory class blocks, secondary accents |
| **Sage** | `#4B7B62` | Muted green, practical/lab session blocks, success states |
| **Signal** | `#A6423A` | Brick red, danger buttons, validation errors, locked blocks |

Typography uses **Inter** for UI elements and **Source Serif 4** for display headings.

---

## Database & Migrations

- **Runtime Engine**: Supabase PostgreSQL (`DATABASE_URL=postgresql://...` — required for both local dev and production; local SQLite runtime is disabled).
- **Test Engine**: Ephemeral in-memory SQLite (`sqlite:///:memory:`) when `TESTING=True` (never connects to Supabase).
- **Versioned Migration Runner (`backend/migrate.py`)**:
  Linear migration chain (`6c → 6e → 6f → 6j`):
  - `6c`: Additive schema for locked blocks, preferences, and section home rooms.
  - `6e`: Assignment foreign key linkage on locked blocks.
  - `6f`: Specialization cohorts, section memberships, and synchronized slots.
  - `6j`: Faculty preference weights, kinds, and validation constraints.

To inspect migration status:
```bash
python -m backend.migrate current
```

To run migrations safely on a database copy:
```bash
python -m backend.migrate --db <path-to-copy.db> upgrade
```
*(The `--allow-live` flag is required if executing migrations directly against the live database).*

---

## CSV Ingestion & Multi-Format Export

### Rooms CSV (`backend/sample_data/rooms_sample.csv`)
```csv
name,room_type,capacity,equipment_count
LH-101,theory,80,
LH-102,theory,80,
CS-LAB-1,lab,40,40
```
- `name`: Normalized room identifier (e.g., `LH 101` $\rightarrow$ `LH-101`).
- `room_type`: `theory` or `lab`.
- `capacity`: Maximum student capacity.
- `equipment_count`: Available workstations (labs only).

### Workload CSV (`backend/sample_data/workload_sample.csv`)
```csv
program,year_label,section,total_students,faculty_name,faculty_type,subject_code,subject_name,session_type,credits,periods_per_week,block_length
BCA,1st Year,A,75,Dr. Sharma,regular,BCA101,Programming in C,theory,4,4,1
BCA,1st Year,A,75,Dr. Sharma,regular,BCA101P,C Programming Lab,practical,2,2,2
```
- Ingestion creates missing programs, enrollments, sections, subjects, and faculty automatically.
- Practical rows automatically generate assignments for each sub-divided lab group (`G1`, `G2`).

### Export Options
Export endpoints produce standalone files formatted per timetable view (one section, faculty member, or room at a time):
- **Excel (`.xlsx`)**: Styled workbook generated with `openpyxl` featuring color-coded theory/lab cells, merged multi-period blocks, and clean typography.
- **CSV (`.csv`)**: Day $\times$ Period tabular grid.
- **Printable HTML (`.html`)**: Self-contained HTML with embedded styles formatted for direct printing.
