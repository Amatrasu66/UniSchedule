"""Foreign-key-enforced delete regression tests.

Enables SQLite ``PRAGMA foreign_keys=ON`` on every connection so SQLite
enforces every foreign key constraint just like PostgreSQL, then exercises
every entity delete endpoint against a fully linked graph of dependent rows.
"""
import os
import tempfile
import unittest

from flask import Flask
from flask_login import LoginManager
from sqlalchemy import event

from backend import models as m
from backend.api_routes import init_api

DAYS = "Mon,Tue,Wed,Thu,Fri"
PERIODS = "|".join(f"p{i}" for i in range(7))


def _enable_sqlite_fk(dbapi_connection, _connection_record):
    cursor = dbapi_connection.cursor()
    cursor.execute("PRAGMA foreign_keys=ON")
    cursor.close()


class DeleteFKIntegrityTestCase(unittest.TestCase):
    """Verify every delete endpoint cleans up PostgreSQL FKs cleanly."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.db_path = os.path.join(self.tmp.name, "fk_delete.db")

        self.app = Flask(__name__)
        self.app.config["SQLALCHEMY_DATABASE_URI"] = "sqlite:///" + self.db_path
        self.app.config["SQLALCHEMY_TRACK_MODIFICATIONS"] = False
        self.app.config["TESTING"] = True
        self.app.secret_key = "fk-delete-test"
        m.db.init_app(self.app)

        self.ctx = self.app.app_context()
        self.ctx.push()
        self.addCleanup(self.ctx.pop)

        event.listen(m.db.engine, "connect", _enable_sqlite_fk)
        self.addCleanup(event.remove, m.db.engine, "connect", _enable_sqlite_fk)

        m.db.create_all()

        lm = LoginManager()
        lm.init_app(self.app)

        @lm.user_loader
        def _load(uid):
            return m.AdminUser.query.get(int(uid))

        init_api(self.app, lm)

        admin = m.AdminUser(username="admin")
        admin.set_password("password123")
        m.db.session.add(admin)
        m.db.session.commit()

        self.client = self.app.test_client()
        resp = self.client.post(
            "/api/login",
            json={"username": "admin", "password": "password123"},
        )
        self.assertEqual(resp.status_code, 200)

        self._seed_linked_graph()

    def tearDown(self):
        try:
            m.db.session.remove()
            m.db.engine.dispose()
        except Exception:
            pass

    def _seed_linked_graph(self):
        m.db.session.add(
            m.Config(
                session_name="FK-Test",
                working_days=DAYS,
                periods=PERIODS,
                break_after_periods=4,
                max_consecutive_teaching=3,
            )
        )
        m.db.session.add(m.Room(id=1, name="R101", room_type="theory", capacity=100))
        m.db.session.add(
            m.Room(id=2, name="L201", room_type="lab", capacity=40, equipment_count=40)
        )
        m.db.session.add(m.Program(id=1, name="BCA", department="CS"))
        m.db.session.add(
            m.Enrollment(id=1, program_id=1, year_label="Y1", total_students=60)
        )
        m.db.session.add(
            m.Section(
                id=1,
                enrollment_id=1,
                name="BCA-1-A",
                student_count=30,
                preferred_theory_room_id=1,
            )
        )
        m.db.session.add(
            m.LabGroup(id=1, section_id=1, name="BCA-1-A-G1", student_count=15)
        )
        m.db.session.add(
            m.Subject(id=1, code="CS101", name="DSA", enrollment_id=1, credits=4)
        )
        m.db.session.add(
            m.Faculty(id=1, name="Dr. Ada", department="CS", weekly_max_hours=24)
        )
        m.db.session.add(
            m.FacultyPreference(
                id=1,
                faculty_id=1,
                kind="TIME_WINDOW",
                subject_id=1,
                section_id=1,
                days="Mon,Tue",
                start_period=0,
                end_period=4,
                weight=5,
            )
        )
        m.db.session.add(
            m.Specialization(
                id=1,
                name="AI Track",
                enrollment_id=1,
                session_type="theory",
                block_length=1,
                periods_per_week=2,
            )
        )
        m.db.session.add(
            m.SpecializationMembership(
                id=1, specialization_id=1, section_id=1, student_count=15
            )
        )
        m.db.session.add(
            m.SpecializationSlot(
                id=1, specialization_id=1, day="Wed", start_period=2, length=1
            )
        )
        # Normal theory assignment
        m.db.session.add(
            m.TeachingAssignment(
                id=1,
                faculty_id=1,
                subject_id=1,
                session_type="theory",
                section_id=1,
                periods_per_week=3,
                block_length=1,
            )
        )
        # Practical lab assignment
        m.db.session.add(
            m.TeachingAssignment(
                id=2,
                faculty_id=1,
                subject_id=1,
                session_type="practical",
                lab_group_id=1,
                periods_per_week=2,
                block_length=2,
            )
        )
        # Specialization assignment
        m.db.session.add(
            m.TeachingAssignment(
                id=3,
                faculty_id=1,
                subject_id=1,
                session_type="theory",
                specialization_id=1,
                periods_per_week=2,
                block_length=1,
            )
        )
        m.db.session.add(
            m.LockedBlock(
                id=1,
                kind="interdepartment",
                assignment_id=1,
                subject_id=1,
                faculty_id=1,
                section_id=1,
                day="Mon",
                start_period=0,
                length=1,
                room_id=1,
                room_locked=True,
                is_external=True,
            )
        )
        # Regular scheduled class
        m.db.session.add(
            m.ScheduledClass(
                id=1,
                assignment_id=2,
                day="Tue",
                start_period=0,
                length=2,
                room_id=2,
            )
        )
        # Locked scheduled class
        m.db.session.add(
            m.ScheduledClass(
                id=2,
                assignment_id=1,
                day="Mon",
                start_period=0,
                length=1,
                room_id=1,
                is_locked=True,
                locked_block_id=1,
            )
        )
        # Specialization scheduled class
        m.db.session.add(
            m.ScheduledClass(
                id=3,
                assignment_id=3,
                day="Wed",
                start_period=2,
                length=1,
                room_id=1,
                slot_id=1,
            )
        )
        m.db.session.commit()

    def test_delete_faculty_cascades_cleanly(self):
        resp = self.client.post("/api/faculty/1/delete")
        self.assertEqual(resp.status_code, 200)
        self.assertTrue(resp.get_json()["ok"])

        m.db.session.expire_all()
        self.assertIsNone(m.Faculty.query.get(1))
        self.assertEqual(m.FacultyPreference.query.filter_by(faculty_id=1).count(), 0)
        self.assertEqual(m.TeachingAssignment.query.filter_by(faculty_id=1).count(), 0)
        self.assertEqual(m.LockedBlock.query.filter_by(faculty_id=1).count(), 0)
        self.assertEqual(m.ScheduledClass.query.count(), 0)

    def test_delete_room_nullifies_refs_and_deletes_scheduled_classes(self):
        resp = self.client.post("/api/rooms/1/delete")
        self.assertEqual(resp.status_code, 200)
        self.assertTrue(resp.get_json()["ok"])

        m.db.session.expire_all()
        self.assertIsNone(m.Room.query.get(1))
        sec = m.Section.query.get(1)
        self.assertIsNotNone(sec)
        self.assertIsNone(sec.preferred_theory_room_id)
        lb = m.LockedBlock.query.get(1)
        self.assertIsNotNone(lb)
        self.assertIsNone(lb.room_id)
        self.assertEqual(m.ScheduledClass.query.filter_by(room_id=1).count(), 0)
        # Room 2 scheduled class remains untouched
        self.assertEqual(m.ScheduledClass.query.filter_by(room_id=2).count(), 1)

    def test_delete_assignment_removes_scheduled_and_locked_blocks(self):
        resp = self.client.post("/api/assignments/1/delete")
        self.assertEqual(resp.status_code, 200)
        self.assertTrue(resp.get_json()["ok"])

        m.db.session.expire_all()
        self.assertIsNone(m.TeachingAssignment.query.get(1))
        self.assertIsNone(m.LockedBlock.query.get(1))
        self.assertEqual(m.ScheduledClass.query.filter_by(assignment_id=1).count(), 0)
        # Other assignments remain
        self.assertEqual(m.TeachingAssignment.query.count(), 2)

    def test_delete_subject_cascades_cleanly(self):
        resp = self.client.post("/api/subjects/1/delete")
        self.assertEqual(resp.status_code, 200)
        self.assertTrue(resp.get_json()["ok"])

        m.db.session.expire_all()
        self.assertIsNone(m.Subject.query.get(1))
        self.assertEqual(m.TeachingAssignment.query.count(), 0)
        self.assertEqual(m.LockedBlock.query.count(), 0)
        self.assertEqual(m.ScheduledClass.query.count(), 0)
        self.assertEqual(m.FacultyPreference.query.count(), 0)

    def test_delete_specialization_cascades_cleanly(self):
        resp = self.client.post("/api/specializations/1/delete")
        self.assertEqual(resp.status_code, 200)
        self.assertTrue(resp.get_json()["ok"])

        m.db.session.expire_all()
        self.assertIsNone(m.Specialization.query.get(1))
        self.assertEqual(m.SpecializationMembership.query.count(), 0)
        self.assertEqual(m.SpecializationSlot.query.count(), 0)
        self.assertIsNone(m.TeachingAssignment.query.get(3))
        self.assertIsNone(m.ScheduledClass.query.get(3))
        # Normal assignments remain untouched
        self.assertEqual(m.TeachingAssignment.query.count(), 2)

    def test_delete_enrollment_cascades_full_hierarchy(self):
        resp = self.client.post("/api/enrollments/1/delete")
        self.assertEqual(resp.status_code, 200)
        self.assertTrue(resp.get_json()["ok"])

        m.db.session.expire_all()
        self.assertIsNone(m.Enrollment.query.get(1))
        self.assertEqual(m.Section.query.count(), 0)
        self.assertEqual(m.LabGroup.query.count(), 0)
        self.assertEqual(m.Subject.query.count(), 0)
        self.assertEqual(m.Specialization.query.count(), 0)
        self.assertEqual(m.SpecializationMembership.query.count(), 0)
        self.assertEqual(m.SpecializationSlot.query.count(), 0)
        self.assertEqual(m.TeachingAssignment.query.count(), 0)
        self.assertEqual(m.LockedBlock.query.count(), 0)
        self.assertEqual(m.ScheduledClass.query.count(), 0)
        self.assertEqual(m.FacultyPreference.query.count(), 0)
        # Program, Faculty, Room remain
        self.assertIsNotNone(m.Program.query.get(1))
        self.assertIsNotNone(m.Faculty.query.get(1))
        self.assertIsNotNone(m.Room.query.get(1))

    def test_delete_program_cascades_full_hierarchy(self):
        resp = self.client.post("/api/programs/1/delete")
        self.assertEqual(resp.status_code, 200)
        self.assertTrue(resp.get_json()["ok"])

        m.db.session.expire_all()
        self.assertIsNone(m.Program.query.get(1))
        self.assertEqual(m.Enrollment.query.count(), 0)
        self.assertEqual(m.Section.query.count(), 0)
        self.assertEqual(m.LabGroup.query.count(), 0)
        self.assertEqual(m.Subject.query.count(), 0)
        self.assertEqual(m.Specialization.query.count(), 0)
        self.assertEqual(m.TeachingAssignment.query.count(), 0)
        self.assertEqual(m.LockedBlock.query.count(), 0)
        self.assertEqual(m.ScheduledClass.query.count(), 0)
        self.assertEqual(m.FacultyPreference.query.count(), 0)

    def test_delete_locked_block_removes_block_and_scheduled_class(self):
        resp = self.client.post("/api/locked-blocks/1/delete")
        self.assertEqual(resp.status_code, 200)
        self.assertTrue(resp.get_json()["ok"])

        m.db.session.expire_all()
        self.assertIsNone(m.LockedBlock.query.get(1))
        self.assertIsNone(m.ScheduledClass.query.get(2))
        self.assertIsNotNone(m.TeachingAssignment.query.get(1))
