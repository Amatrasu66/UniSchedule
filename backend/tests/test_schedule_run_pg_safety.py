"""Tests for /api/schedule/run snapshot safety (lab_group.section_id), async 202 polling, traceback logging, and failure recovery."""
import time
from unittest.mock import patch

from backend.app import create_app
from backend.models import (
    Enrollment,
    Faculty,
    LabGroup,
    Program,
    Room,
    ScheduledClass,
    Section,
    SolverRun,
    Subject,
    TeachingAssignment,
    UserProfile,
    db,
)


def _make_app(monkeypatch):
    monkeypatch.setenv("TESTING", "1")
    return create_app(testing=True, database_url="sqlite:///:memory:")


def test_schedule_run_practical_snapshot_and_bulk_write(monkeypatch):
    app = _make_app(monkeypatch)
    client = app.test_client()
    admin_uid = "00000000-0000-0000-0000-000000000099"

    with app.app_context():
        db.session.add(UserProfile(id=admin_uid, email="admin@example.com", full_name="Admin", role="admin", is_active=True))
        r_th = Room(name="R101", room_type="theory", capacity=80)
        r_lab = Room(name="LAB1", room_type="lab", capacity=40, equipment_count=40)
        prog = Program(name="BCA")
        fac = Faculty(name="Dr. Ada", faculty_type="regular", weekly_max_hours=20)
        db.session.add_all([r_th, r_lab, prog, fac])
        db.session.flush()

        enr = Enrollment(program_id=prog.id, year_label="Year 1", total_students=60)
        db.session.add(enr)
        db.session.flush()

        sec = Section(enrollment_id=enr.id, name="BCA-1-A", student_count=60)
        db.session.add(sec)
        db.session.flush()

        lg = LabGroup(section_id=sec.id, name="BCA-1-A-G1", student_count=30)
        subj = Subject(code="CS101", name="Algorithms", enrollment_id=enr.id, credits=3)
        db.session.add_all([lg, subj])
        db.session.flush()

        ta_theory = TeachingAssignment(
            faculty_id=fac.id, subject_id=subj.id, session_type="theory",
            section_id=sec.id, periods_per_week=1, block_length=1,
        )
        ta_lab = TeachingAssignment(
            faculty_id=fac.id, subject_id=subj.id, session_type="practical",
            lab_group_id=lg.id, periods_per_week=2, block_length=2,
        )
        db.session.add_all([ta_theory, ta_lab])
        db.session.commit()

    with patch("backend.auth.verify_supabase_jwt", return_value={"sub": admin_uid, "email": "admin@example.com"}):
        resp = client.post("/api/schedule/run", headers={"Authorization": "Bearer tok"})

    assert resp.status_code == 200
    body = resp.get_json()
    assert body["ok"] is True
    assert body["placements"] == 2

    with app.app_context():
        rows = ScheduledClass.query.all()
        assert len(rows) == 2
        assert all(r.version == 1 for r in rows)
        assert all(str(r.updated_by) == admin_uid for r in rows)
        latest_run = SolverRun.query.order_by(SolverRun.id.desc()).first()
        assert latest_run.status == "completed"
        assert latest_run.finished_at is not None


def test_schedule_run_unhandled_exception_logs_traceback_and_unlocks_solver(monkeypatch, capsys):
    app = _make_app(monkeypatch)
    client = app.test_client()
    admin_uid = "00000000-0000-0000-0000-000000000098"

    with app.app_context():
        db.session.add(UserProfile(id=admin_uid, email="admin2@example.com", full_name="Admin2", role="admin", is_active=True))
        db.session.commit()

    with patch("backend.auth.verify_supabase_jwt", return_value={"sub": admin_uid, "email": "admin2@example.com"}):
        with patch("backend.api_routes.run_scheduler", side_effect=RuntimeError("boom in solver")):
            resp = client.post("/api/schedule/run", headers={"Authorization": "Bearer tok"})

        assert resp.status_code == 500
        captured = capsys.readouterr()
        assert "RuntimeError: boom in solver" in captured.err

        with app.app_context():
            latest_run = SolverRun.query.order_by(SolverRun.id.desc()).first()
            assert latest_run.status == "failed"
            assert "boom in solver" in (latest_run.error_message or "")

        # Subsequent run must NOT be blocked by 409 SOLVER_BUSY
        with patch("backend.api_routes.run_scheduler", return_value=("NO_SESSIONS", [], "No sessions")):
            resp2 = client.post("/api/schedule/run", headers={"Authorization": "Bearer tok"})
        assert resp2.status_code == 422


def test_schedule_run_async_202_and_status_polling(monkeypatch, tmp_path):
    monkeypatch.setenv("TESTING", "1")
    db_file = tmp_path / "async_solve.db"
    app = create_app(testing=True, database_url=f"sqlite:///{db_file}")
    client = app.test_client()
    admin_uid = "00000000-0000-0000-0000-000000000097"

    with app.app_context():
        db.session.add(UserProfile(id=admin_uid, email="admin3@example.com", full_name="Admin3", role="admin", is_active=True))
        r_th = Room(name="R201", room_type="theory", capacity=80)
        prog = Program(name="MCA")
        fac = Faculty(name="Dr. Grace", faculty_type="regular", weekly_max_hours=20)
        db.session.add_all([r_th, prog, fac])
        db.session.flush()
        enr = Enrollment(program_id=prog.id, year_label="Year 1", total_students=40)
        db.session.add(enr)
        db.session.flush()
        sec = Section(enrollment_id=enr.id, name="MCA-1-A", student_count=40)
        db.session.add(sec)
        db.session.flush()
        subj = Subject(code="MC101", name="Systems", enrollment_id=enr.id, credits=3)
        db.session.add(subj)
        db.session.flush()
        ta = TeachingAssignment(
            faculty_id=fac.id, subject_id=subj.id, session_type="theory",
            section_id=sec.id, periods_per_week=1, block_length=1,
        )
        db.session.add(ta)
        db.session.commit()

    with patch("backend.auth.verify_supabase_jwt", return_value={"sub": admin_uid, "email": "admin3@example.com"}):
        resp = client.post("/api/schedule/run?async=1", headers={"Authorization": "Bearer tok"})
        assert resp.status_code == 202
        body = resp.get_json()
        assert body["status"] == "running"
        run_id = body["run_id"]

        final_run = None
        for _ in range(40):
            poll = client.get(f"/api/schedule/runs/{run_id}", headers={"Authorization": "Bearer tok"})
            assert poll.status_code == 200
            data = poll.get_json()
            if data["run"]["status"] in ("completed", "failed"):
                final_run = data
                break
            time.sleep(0.1)

        assert final_run is not None
        assert final_run["run"]["status"] == "completed"
        assert final_run["placements_count"] == 1


def test_presolve_lab_capacity_fails_immediately_without_cpsat():
    from types import SimpleNamespace
    from backend.solver.runner import run_scheduler

    rooms = [SimpleNamespace(id=1, name="LAB1", room_type="lab", capacity=40, equipment_count=40)]
    # 1 lab room * 2 days * 2 periods = 4 weekly slots; demand = 6 lab periods
    assignments = [
        SimpleNamespace(
            id=1, faculty_id=10, subject_id=100, session_type="practical",
            section_id=None, lab_group_id=1, periods_per_week=6, block_length=2,
            specialization_id=None,
            lab_group=SimpleNamespace(id=1, section_id=1, name="BCA-1-A-G1", student_count=30),
            group_size=lambda: 30, group_label=lambda: "BCA-1-A-G1", group_key=lambda: "labgroup:1",
        )
    ]
    with patch("ortools.sat.python.cp_model.CpSolver.Solve") as mock_solve:
        status, placements, msg = run_scheduler(
            assignments, rooms, {10: set()}, ["Mon", "Tue"], 2,
            break_after=None, max_consecutive=3, time_limit_seconds=30,
        )
    assert mock_solve.call_count == 0
    assert status == "INFEASIBLE"
    assert placements == []
    assert "6 lab periods" in msg
    assert "1 lab rooms only provide 4 weekly slots" in msg
    assert "at least 2 lab rooms" in msg
