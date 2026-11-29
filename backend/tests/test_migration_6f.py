"""Unit tests for the Phase 6F migration (teaching_assignment.specialization_id)."""
import importlib
import os
import sqlite3
import tempfile
import unittest

UP = importlib.import_module("backend.migrations.versions.6f_specializations")


def _pre_6f_schema(con):
    con.execute("CREATE TABLE specialization (id INTEGER PRIMARY KEY, name VARCHAR(120))")
    con.execute("CREATE TABLE teaching_assignment (id INTEGER PRIMARY KEY, faculty_id INTEGER, "
                "subject_id INTEGER, session_type VARCHAR(20), section_id INTEGER, "
                "lab_group_id INTEGER, periods_per_week INTEGER, block_length INTEGER)")
    con.execute("INSERT INTO specialization VALUES (1, 'Cyber Security')")
    con.execute("INSERT INTO teaching_assignment VALUES (1, 1, 1, 'theory', 1, NULL, 3, 1)")
    con.commit()


class TestMigration6F(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.db = os.path.join(self.tmp.name, "t6f.db")
        con = sqlite3.connect(self.db)
        _pre_6f_schema(con)
        con.close()

    def test_upgrade_adds_column_and_index(self):
        con = sqlite3.connect(self.db)
        try:
            UP.upgrade(con)
            con.commit()
            cols = [r[1] for r in con.execute("PRAGMA table_info('teaching_assignment')")]
            self.assertIn("specialization_id", cols)
            idx = [r[0] for r in con.execute("SELECT name FROM sqlite_master WHERE type='index'")]
            self.assertIn("ix_teaching_assignment_specialization", idx)
            row = con.execute(
                "SELECT id, session_type, specialization_id FROM teaching_assignment WHERE id=1"
            ).fetchone()
            self.assertEqual(row, (1, "theory", None))
        finally:
            con.close()

    def test_upgrade_is_idempotent(self):
        con = sqlite3.connect(self.db)
        try:
            UP.upgrade(con)
            UP.upgrade(con)
            con.commit()
            cols = [r[1] for r in con.execute("PRAGMA table_info('teaching_assignment')")]
            self.assertEqual(cols.count("specialization_id"), 1)
            self.assertEqual(
                con.execute("SELECT COUNT(*) FROM teaching_assignment").fetchone()[0], 1
            )
        finally:
            con.close()

    def test_downgrade_removes_column_and_index(self):
        con = sqlite3.connect(self.db)
        try:
            UP.upgrade(con)
            con.commit()
            UP.downgrade(con)
            con.commit()
            cols = [r[1] for r in con.execute("PRAGMA table_info('teaching_assignment')")]
            self.assertNotIn("specialization_id", cols)
            idx = [r[0] for r in con.execute("SELECT name FROM sqlite_master WHERE type='index'")]
            self.assertNotIn("ix_teaching_assignment_specialization", idx)
            self.assertEqual(
                con.execute("SELECT COUNT(*) FROM teaching_assignment").fetchone()[0], 1
            )
        finally:
            con.close()

    def test_revision_chain(self):
        self.assertEqual(UP.revision, "6f_specializations")
        self.assertEqual(UP.down_revision, "6e_locked_assignment")
