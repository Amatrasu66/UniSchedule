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
    Specialization,
    SpecializationMembership,
    Subject,
    TeachingAssignment,
    UserProfile,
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


def test_import_workload_lab_group_elective_and_replace(monkeypatch):
    from unittest.mock import patch

    app = _make_app(monkeypatch)
    client = app.test_client()
    admin_uid = "00000000-0000-0000-0000-000000000123"

    with app.app_context():
        db.session.add(UserProfile(id=admin_uid, email="admin@example.com", full_name="Admin", role="admin", is_active=True))
        # Seed stale data that replace=true must wipe
        old_prog = Program(name="OLD_PROG")
        old_fac = Faculty(name="Old Prof")
        db.session.add_all([old_prog, old_fac])
        db.session.commit()

    csv_body = "\n".join([
        "program,year_label,section,total_students,faculty_name,subject_code,subject_name,session_type,periods_per_week,block_length,lab_group,elective",
        # Core section A (60 students -> 2 lab groups G1, G2)
        "BCA,Sem 4,A,60,Prof. One,SCS301,OS,theory,3,1,,",
        # Split-faculty lab: G1 taught by Prof. One, G2 taught by Prof. Two
        "BCA,Sem 4,A,60,Prof. One,SCS306,Major Project,practical,2,2,G1,",
        "BCA,Sem 4,A,60,Prof. Two,SCS306,Major Project,practical,2,2,GP2,",
        # Whole-section combined lab (`all`): 1 assignment targeting section directly
        "BCA,Sem 4,A,60,Prof. Three,SCS157,PC Assembly,practical,2,2,all,",
        # Elective Specialization linked under BCA Sem 4
        "BCA,Sem 4,Elective MERN,40,Prof. Four,SCS410,MERN Stack,theory,3,1,,yes",
    ]).encode("utf-8")

    with patch("backend.auth.verify_supabase_jwt", return_value={"sub": admin_uid, "email": "admin@example.com"}):
        resp = client.post(
            "/api/import/workload",
            data={"file": (io.BytesIO(csv_body), "workload.csv"), "replace": "true"},
            content_type="multipart/form-data",
            headers={"Authorization": "Bearer tok"},
        )

    assert resp.status_code == 200
    payload = resp.get_json()
    assert payload["ok"] is True
    assert payload["errors"] == []

    with app.app_context():
        assert Program.query.filter_by(name="OLD_PROG").first() is None
        assert Faculty.query.filter_by(name="Old Prof").first() is None
        assert Section.query.count() == 1
        sec = Section.query.first()
        assert sec.name == "A"
        assert LabGroup.query.count() == 2

        # Split-faculty labs: 1 assignment for G1, 1 for G2
        proj_tas = TeachingAssignment.query.join(Subject).filter(Subject.code == "SCS306").all()
        assert len(proj_tas) == 2
        assert {ta.lab_group.name for ta in proj_tas} == {"A-G1", "A-G2"}

        # Whole-section `all` lab: 1 assignment targeting section directly
        pc_tas = TeachingAssignment.query.join(Subject).filter(Subject.code == "SCS157").all()
        assert len(pc_tas) == 1
        assert pc_tas[0].section_id == sec.id
        assert pc_tas[0].lab_group_id is None

        # Elective Specialization linked to parent section A
        specs = Specialization.query.all()
        assert len(specs) == 1
        assert specs[0].name == "Elective MERN"
        memberships = SpecializationMembership.query.filter_by(specialization_id=specs[0].id).all()
        assert len(memberships) == 1
        assert memberships[0].section_id == sec.id
        assert memberships[0].student_count == 40
        spec_tas = TeachingAssignment.query.filter_by(specialization_id=specs[0].id).all()
        assert len(spec_tas) == 1
