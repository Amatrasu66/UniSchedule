"""Tests verifying O(1) batched SQL query counts for CSV imports."""
import io
from sqlalchemy import event

from backend.app import create_app
from backend.csv_import import import_rooms_csv, import_workload_csv
from backend.models import (
    Config,
    Enrollment,
    Faculty,
    LabGroup,
    Program,
    Room,
    Section,
    Subject,
    TeachingAssignment,
    db,
)


def _make_app(monkeypatch):
    monkeypatch.setenv("TESTING", "1")
    return create_app(testing=True, database_url="sqlite:///:memory:")


def test_import_workload_50_rows_is_bounded_o1_queries(monkeypatch):
    app = _make_app(monkeypatch)

    header = "program,year_label,section,total_students,faculty_name,subject_code,subject_name,session_type,periods_per_week,block_length\n"
    rows = []
    for i in range(50):
        prog = f"PROG-{i % 5}"
        year = f"Year-{(i % 2) + 1}"
        sec = f"{prog}-{year}-S{((i // 2) % 2) + 1}"
        fac = f"Prof. Faculty {i % 10}"
        code = f"SUBJ-{i:03d}"
        name = f"Subject {i}"
        stype = "practical" if i % 3 == 0 else "theory"
        ppw = 2 if stype == "practical" else 3
        blen = 2 if stype == "practical" else 1
        rows.append(f"{prog},{year},{sec},60,{fac},{code},{name},{stype},{ppw},{blen}")

    csv_bytes = (header + "\n".join(rows)).encode("utf-8")

    with app.app_context():
        cfg = Config.query.first()
        sql_count = 0

        def count_sql(conn, cursor, statement, parameters, context, executemany):
            nonlocal sql_count
            sql_count += 1

        event.listen(db.engine, "before_cursor_execute", count_sql)
        try:
            counts, errors = import_workload_csv(io.BytesIO(csv_bytes), cfg)
        finally:
            event.remove(db.engine, "before_cursor_execute", count_sql)

        assert errors == []
        assert counts["programs"] == 5
        assert counts["enrollments"] == 10
        assert counts["sections"] == 20
        assert counts["lab_groups"] == 40
        assert counts["faculty"] == 10
        assert counts["subjects"] == 50
        assert counts["assignments"] == 67
        assert Program.query.count() == 5
        assert Enrollment.query.count() == 10
        assert Section.query.count() == 20
        assert LabGroup.query.count() == 40
        assert Faculty.query.count() == 10
        assert Subject.query.count() == 50
        assert TeachingAssignment.query.count() == 67
        assert sql_count < 30, f"Expected <30 SQL statements for 50-row import, got {sql_count}"


def test_import_rooms_30_rows_is_bounded_o1_queries(monkeypatch):
    app = _make_app(monkeypatch)

    header = "name,room_type,capacity,equipment_count\n"
    rows = [f"R-{i:03d},{'lab' if i % 2 == 0 else 'theory'},60,{30 if i % 2 == 0 else ''}" for i in range(30)]
    csv_bytes = (header + "\n".join(rows)).encode("utf-8")

    with app.app_context():
        sql_count = 0

        def count_sql(conn, cursor, statement, parameters, context, executemany):
            nonlocal sql_count
            sql_count += 1

        event.listen(db.engine, "before_cursor_execute", count_sql)
        try:
            counts, errors = import_rooms_csv(io.BytesIO(csv_bytes))
        finally:
            event.remove(db.engine, "before_cursor_execute", count_sql)

        assert errors == []
        assert counts == {"created": 30, "updated": 0}
        assert Room.query.count() == 30
        assert sql_count < 10, f"Expected <10 SQL statements for 30-row rooms import, got {sql_count}"
