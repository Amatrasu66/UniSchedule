# UniSchedule

UniSchedule is an automated university timetable generation, optimization, and management system. Built for academic administrators, it combines an administrative React frontend with an OR-Tools CP-SAT constraint programming backend to generate conflict-free academic schedules and support post-generation adjustments (interactive manual moves, faculty reassignments, and faculty swaps).

The system models complex academic constraints — room capacities and equipment, faculty availability and workload limits, student cohorts split into theory sections and lab groups, lunch-break preservation, consecutive-teaching caps, high-workload theory distribution rules, interdepartment locked blocks, and synchronized specialization cohorts — and exports results across Section, Faculty, and Room views in Excel (`.xlsx`), CSV (`.csv`), or printable HTML.

## Overview & Capabilities

1. **Curriculum & Resource Modeling**: Define rooms (type, capacity, equipment), faculty (types, workload caps, availability matrices, soft preferences), degree programs, student enrollments (with automated section and lab-group generation), and subject catalogs.
2. **Automated Conflict-Free Solving**: Google OR-Tools CP-SAT solver computes optimal weekly timetables satisfying all hard physical and institutional constraints while optimizing compactness and teacher/room preferences.
3. **Interactive Timetable Editor**: Administrators can fine-tune generated timetables through atomic manual moves, candidate placement validation (dry-run conflict checking), and immediate cross-surface propagation without regenerating the whole timetable.
4. **Faculty Operations**: Safe, dry-run-validated single-assignment faculty reassignments and atomic two-assignment faculty swaps with full conflict detection and rollback guarantees.
5. **Specializations & Electives**: Synchronized multi-section elective cohorts with section-level membership quotas and shared time windows.
6. **Interdepartment Locked Blocks**: Integration of externally scheduled or fixed sessions that deduct assignment demand and pin solver occupancy.
7. **Comprehensive Timetable Visualizations**: Responsive multi-view calendar grids for Sections, Faculty members, and Rooms, plus an institution-wide "Who's Free" hourly matrix.
8. **Multi-Format Exports & Bulk Ingestion**: Download schedules in styled Excel (`.xlsx`), standard CSV, or printable HTML; import rooms and workload catalogs via structured CSV upload.

## Quickstart

### Prerequisites
- Python 3.12+
- Node.js 18+ and npm

### 1. Backend
```bash
python -m venv venv
source venv/bin/activate        # Windows: venv\Scripts\activate
pip install -r backend/requirements.txt
python -m backend.app           # Serves on http://127.0.0.1:5050
```

Optionally load sample data:
```bash
python -m backend.seed_demo
```

### 2. Frontend
```bash
cd frontend
npm install
npm run dev                     # Proxies /api, /export, /import/sample to :5050
```

## Environment Setup

Copy `.env.example` to `.env` at the repository root and configure your Supabase PostgreSQL and Auth environment variables (`DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SECRET_KEY`, `INSTITUTION_NAME`, and `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` for `frontend/.env`). Local development and production both connect directly to Supabase PostgreSQL via `DATABASE_URL` — local SQLite runtime databases are disabled. Never commit `.env` or `.db` files. See [Deployment & Operations](docs/deployment.md) for full details.

## Test Commands

```bash
# Backend (from backend/ or repo root with venv active)
pytest

# Frontend (from frontend/)
npm run lint
npm test
npm run build
```

## Documentation

- [Architecture & Internals](docs/architecture.md) — System architecture, project structure, CP-SAT constraints, backend services, frontend architecture, migrations, and CSV/export formats.
- [API Reference](docs/api.md) — Full `/api/*` endpoint catalog and Phase 6Q unified error contract.
- [Deployment, Testing & Operations](docs/deployment.md) — Production setup, environment variables, release hardening, and test suite breakdown.
