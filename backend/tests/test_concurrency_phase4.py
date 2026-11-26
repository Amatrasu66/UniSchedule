"""Phase 4 tests: optimistic locking (409), audit attribution, and solver DB lock."""
import os
import tempfile
import unittest
from unittest import mock
import uuid


class TestConcurrencyPhase4(unittest.TestCase):
    def setUp(self):
        from flask import Flask
        from flask_login import LoginManager
        from backend import models as m
        from backend.api_routes import init_api

        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.app = Flask(__name__)
        self.app.config["SQLALCHEMY_DATABASE_URI"] = "sqlite:///" + os.path.join(
            self.tmp.name, "conc.db"
        )
        self.app.config["SQLALCHEMY_TRACK_MODIFICATIONS"] = False
        self.app.secret_key = "conc-test"
        m.db.init_app(self.app)
        self.m = m
        self.ctx = self.app.app_context()
        self.ctx.push()
        self.addCleanup(self.ctx.pop)
        m.db.create_all()

        self.admin_id = str(uuid.uuid4())
        m.db.session.add(
            m.UserProfile(
                id=self.admin_id,
                email="admin@uni.edu",
                full_name="Admin",
                role="admin",
                is_active=True,
            )
        )
        m.db.session.add(
            m.Config(
                session_name="P4",
                working_days="Mon,Tue,Wed",
                periods="|".join(f"p{i}" for i in range(6)),
                break_after_periods=3,
                max_consecutive_teaching=3,
            )
        )
        m.db.session.add(m.Program(id=1, name="BCA"))
        m.db.session.add(m.Enrollment(id=1, program_id=1, year_label="Y1", total_students=60))
        m.db.session.add(m.Section(id=1, enrollment_id=1, name="BCA-1-A", student_count=30))
        m.db.session.add(m.Room(id=1, name="101", room_type="theory", capacity=100))
        m.db.session.add(m.Room(id=2, name="102", room_type="theory", capacity=100))
        m.db.session.add(m.Faculty(id=1, name="F1", weekly_max_hours=24))
        m.db.session.add(m.Faculty(id=2, name="F2", weekly_max_hours=24))
        m.db.session.add(m.Faculty(id=3, name="F3", weekly_max_hours=24))
        m.db.session.add(m.Subject(id=1, name="SUB1", enrollment_id=1))
        m.db.session.add(
            m.TeachingAssignment(
                id=1, faculty_id=1, subject_id=1, session_type="theory",
                section_id=1, periods_per_week=1, block_length=1, version=1,
            )
        )
        m.db.session.add(
            m.TeachingAssignment(
                id=2, faculty_id=2, subject_id=1, session_type="theory",
                section_id=1, periods_per_week=1, block_length=1, version=1,
            )
        )
        m.db.session.add(
            m.ScheduledClass(
                id=1, assignment_id=1, day="Mon", start_period=0,
                length=1, room_id=1, run_id="r1", version=1,
            )
        )
        m.db.session.commit()

        lm = LoginManager()
        lm.init_app(self.app)
        init_api(self.app, lm)
        self.client = self.app.test_client()
        self.headers = {"Authorization": f"Bearer tok-{self.admin_id}"}

    def tearDown(self):
        try:
            self.m.db.session.remove()
            self.m.db.engine.dispose()
        except Exception:
            pass

    def _mock_admin(self):
        return mock.patch(
            "backend.auth.verify_supabase_jwt",
            return_value={"sub": self.admin_id, "aud": "authenticated"},
        )

    def test_move_optimistic_locking_and_audit(self):
        with self._mock_admin():
            # Valid version succeeds and increments version + sets updated_by
            ok = self.client.post(
                "/api/schedule/classes/1/move",
                json={"day": "Tue", "start_period": 1, "room_id": 2, "version": 1},
                headers=self.headers,
            )
            self.assertEqual(ok.status_code, 200)
            sc_json = ok.get_json()["scheduled_class"]
            self.assertEqual(sc_json["version"], 2)
            self.assertEqual(sc_json["updated_by"], self.admin_id)

            # Stale version=1 now returns 409 STALE_VERSION and leaves row untouched
            stale = self.client.post(
                "/api/schedule/classes/1/move",
                json={"day": "Wed", "start_period": 2, "room_id": 1, "version": 1},
                headers=self.headers,
            )
            self.assertEqual(stale.status_code, 409)
            body = stale.get_json()
            self.assertEqual(body["code"], "STALE_VERSION")
            self.assertEqual(body["details"]["current_version"], 2)
            sc = self.m.db.session.get(self.m.ScheduledClass, 1)
            self.assertEqual((sc.day, sc.start_period, sc.room_id), ("Tue", 1, 2))

    def test_reassign_and_swap_stale_version_409(self):
        with self._mock_admin():
            stale_reassign = self.client.post(
                "/api/assignments/1/reassign",
                json={"faculty_id": 3, "version": 99},
                headers=self.headers,
            )
            self.assertEqual(stale_reassign.status_code, 409)
            self.assertEqual(stale_reassign.get_json()["code"], "STALE_VERSION")

            stale_swap = self.client.post(
                "/api/assignments/swap",
                json={"assignment_a_id": 1, "assignment_b_id": 2, "version_a": 99},
                headers=self.headers,
            )
            self.assertEqual(stale_swap.status_code, 409)
            self.assertEqual(stale_swap.get_json()["code"], "STALE_VERSION")

    def test_overlapping_solver_run_rejected_with_409(self):
        # Insert an active running SolverRun
        self.m.db.session.add(self.m.SolverRun(status="running"))
        self.m.db.session.commit()

        with self._mock_admin():
            status_resp = self.client.get("/api/schedule/status", headers=self.headers)
            self.assertEqual(status_resp.status_code, 200)
            self.assertTrue(status_resp.get_json()["active"])

            busy_resp = self.client.post(
                "/api/schedule/run",
                json={},
                headers=self.headers,
            )
            self.assertEqual(busy_resp.status_code, 409)
            self.assertEqual(busy_resp.get_json()["code"], "SOLVER_BUSY")
