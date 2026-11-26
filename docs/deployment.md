# UniSchedule — Deployment, Testing & Operations

## Local Development & Deployment

### Prerequisites
- Python 3.12+
- Node.js 18+ and npm

### 1. Backend Setup
From the repository root:
```bash
# Create and activate virtual environment
python -m venv venv
# Windows:
venv\Scripts\activate
# macOS/Linux:
source venv/bin/activate

# Install backend dependencies
pip install -r backend/requirements.txt

# Run the Flask development server (serves on http://127.0.0.1:5050)
python -m backend.app
```

### 2. Frontend Setup
From the `frontend/` directory:
```bash
cd frontend

# Install Node dependencies
npm install

# Start Vite development server
npm run dev
```
The Vite development server runs on its default port and automatically proxies `/api`, `/export`, and `/import/sample` requests to the Flask backend at `http://127.0.0.1:5050`.

### 3. Loading Demo Data (Optional)
To populate the database with sample departments, rooms, faculty, and workload:
```bash
python -m backend.seed_demo
```
Then navigate to **Timetable** $\rightarrow$ **Generate Timetable** in the web interface.

### 4. Production Deployment (Single-Origin Process)
Build the React frontend into static assets and serve via Gunicorn:
```bash
# Build React static bundle
cd frontend
npm install
npm run build
cd ..

# Start single-origin production server
gunicorn backend.app:app --bind 0.0.0.0:$PORT --workers 2 --timeout 90
```
Flask serves the compiled bundle from `frontend/dist/` with an SPA fallback for non-API GET requests while preserving 405 Method Not Allowed semantics for API routes.

---

## Environment Configuration

Copy `.env.example` to `.env` in the repository root. Never commit `.env` or sensitive credentials to version control.

| Variable | Default | Purpose |
| :--- | :--- | :--- |
| `DATABASE_URL` | `sqlite:///timetable.db` | Database connection URI (`sqlite:///timetable.db` or PostgreSQL URI). |
| `SECRET_KEY` | *(Generated on boot)* | Cryptographic key used to sign session cookies. **Must be fixed in production.** |
| `ADMIN_USERNAME` | `admin` | Initial administrator login username created on first run. |
| `ADMIN_PASSWORD` | *(Generated on boot)* | Initial administrator login password. If unset, a random password is printed once to the console. |
| `INSTITUTION_NAME` | `UniSchedule Demo` | Institutional title displayed on dashboard and session headers. |

---

## Production Safety & Release Hardening

Following Phase 6V hardening, UniSchedule implements strict operational safety practices:

1. **State Isolation**: Database mutation, migration tests, and solver benchmarks use isolated temporary SQLite databases (`tempfile.NamedTemporaryFile`) and never mutate reference demo files.
2. **Copy-on-Write Migrations**: Production database upgrades operate on verified copies using `python -m backend.migrate --db <path.db> upgrade` before swapping files into production.
3. **Audit Safety**: The standalone audit CLI (`python -m backend.audit_schedule`) strictly opens SQLite with `uri=True` and `mode=ro` preventing any schema creation or row mutation.
4. **Session-Cookie Security**: The React frontend communicates strictly over same-origin requests using HTTP-only session cookies. No JWTs, access tokens, or credentials are stored in `localStorage` or `sessionStorage`.
5. **Deterministic Diagnostics**: Solver infeasibility returns detailed conflict metadata (e.g. blocking locked block IDs) to administrators while preventing internal server crashes.

---

## Verification & Automated Test Suite

The UniSchedule repository includes a comprehensive automated test suite covering all backend constraints, API contracts, solver objectives, and frontend integration behaviors:

### Backend Pytest Suite (633 Tests)
Located in `backend/tests/`:
- `test_hn1.py`, `test_hn1_capacity.py` — High-workload consecutive theory limits and capacity rules
- `test_scheduler_objective_6s.py` — Hierarchy of CP-SAT soft objective tiers and benchmarks
- `test_scheduler_status_6t.py` — Solver status mapping (`OPTIMAL`, `FEASIBLE`, `INFEASIBLE`, `UNKNOWN`)
- `test_manual_edits_6g.py`, `test_manual_edits_6n.py` — Atomic class moves and candidate validator
- `test_faculty_reassignment_6h.py` — Workload caps and availability checks during reassignment
- `test_faculty_swap_6h.py` — Atomic two-assignment faculty exchanges
- `test_locked_blocks_6e.py` — Interdepartment locked blocks demand deduction and occupancy pinning
- `test_specializations_6f.py` — Specialization multi-section cohorts, quotas, and synchronized slots
- `test_preferred_room_6i.py`, `test_preferred_room_validator_6i.py` — Home room soft preferences
- `test_faculty_preferences_6j.py` — Faculty time windows and day-off soft weights
- `test_errors_6q.py` — Unified API error contract, sanitization, and error envelopes
- `test_timetable_cells_6r.py` — Lane/block rendering semantics and cell shape contracts
- `test_frontend_integration_contracts_6u.py` — End-to-end API contract testing for frontend
- `test_production_safety_6v.py` — Production startup, SPA catch-all, and regression hardening
- `test_audit_readonly.py` — Read-only verification tool validation

Run the backend test suite:
```bash
pytest
```

### Frontend Vitest Suite (162 Tests)
Located across `frontend/src/**/__tests__/`:
- `sidebar-shadcn.test.jsx` — Responsive AppShell, sidebar collapse states, route matching
- `universal-search.test.jsx` — Global search modal, keyboard shortcuts, navigation
- `timetable-6r.test.jsx` — Timetable grid rendering, merged cells, parallel lanes, accessibility
- `api-contract-6u.test.js` — Client API contracts and error normalization
- `error-components-6q.test.jsx`, `errors-6q.test.js` — Safe error presentation and failure code handling
- `propagation.test.js`, `invalidation.test.js` — Cross-surface event bus and cache invalidation
- `cross-surface.test.jsx` — Multi-surface synchronization matrix

Run the frontend test suite:
```bash
cd frontend
npm test
```
