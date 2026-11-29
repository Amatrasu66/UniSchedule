"""Unit tests for the Phase 6E migration (locked_block.assignment_id)."""
import importlib
import os
import sqlite3
import tempfile
import unittest

UP = importlib.import_module("backend.migrations.versions.6e_locked_assignment")


def _pre_6e_schema(con):
    con.execute("CREATE TABLE teaching_assignment (id INTEGER PRIMARY KEY, faculty_id INTEGER)")
    con.execute("CREATE TABLE locked_block (id INTEGER PRIMARY KEY, kind VARCHAR(30), "
                "subject_id INTEGER, faculty_id INTEGER, day VARCHAR(10), start_period INTEGER)")
    con.execute("INSERT INTO teaching_assignment VALUES (1, 1)")
    con.execute("INSERT INTO locked_block VALUES (1, 'interdepartment', 1, 1, 'Mon', 0)")
    con.commit()


class TestMigration6E(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.db = os.path.join(self.tmp.name, "t6e.db")
        con = sqlite3.connect(self.db)
        _pre_6e_schema(con)
        con.close()

    def test_upgrade_adds_assignment_id_and_preserves_rows(self):
        con = sqlite3.connect(self.db)
        try:
            UP.upgrade(con)
            con.commit()
            cols = [r[1] for r in con.execute("PRAGMA table_info('locked_block')")]
            self.assertIn("assignment_id", cols)
            row = con.execute("SELECT id, kind, assignment_id FROM locked_block WHERE id=1").fetchone()
            self.assertEqual(row, (1, "interdepartment", None))
        finally:
            con.close()

    def test_upgrade_is_idempotent(self):
        con = sqlite3.connect(self.db)
        try:
            UP.upgrade(con)
            UP.upgrade(con)
            con.commit()
            cols = [r[1] for r in con.execute("PRAGMA table_info('locked_block')")]
            self.assertEqual(cols.count("assignment_id"), 1)
            self.assertEqual(con.execute("SELECT COUNT(*) FROM locked_block").fetchone()[0], 1)
        finally:
            con.close()

    def test_downgrade_removes_assignment_id(self):
        con = sqlite3.connect(self.db)
        try:
            UP.upgrade(con)
            con.commit()
            UP.downgrade(con)
            con.commit()
            cols = [r[1] for r in con.execute("PRAGMA table_info('locked_block')")]
            self.assertNotIn("assignment_id", cols)
            self.assertEqual(con.execute("SELECT COUNT(*) FROM locked_block").fetchone()[0], 1)
        finally:
            con.close()

    def test_revision_chain(self):
        self.assertEqual(UP.revision, "6e_locked_assignment")
        self.assertEqual(UP.down_revision, "6c_additive_schema")
