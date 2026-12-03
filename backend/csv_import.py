"""CSV import: rooms.csv and workload.csv -> DB records (batched O(1) round-trips)."""
import csv
import io
import math
from collections import defaultdict

from backend.models import (db, Room, Faculty, Program, Enrollment, Section,
                             LabGroup, Subject, TeachingAssignment)
from backend.validators import normalize_room_name, RoomNameError


def _split_evenly(total, n):
    base = total // n
    rem = total % n
    return [base + 1] * rem + [base] * (n - rem)


def _bulk_insert_returning(model, rows):
    """Insert rows in one multi-row VALUES ... RETURNING statement."""
    if not rows:
        return []
    return list(db.session.scalars(db.insert(model).values(rows).returning(model)))


def import_rooms_csv(file_storage):
    text = file_storage.read().decode("utf-8-sig")
    reader = csv.DictReader(io.StringIO(text))
    parsed_rows = []
    errors = []
    for i, row in enumerate(reader, start=2):
        try:
            name = normalize_room_name(row["name"])
            room_type = row["room_type"].strip().lower()
            capacity = int(row["capacity"])
            equip_raw = (row.get("equipment_count") or "").strip()
            equipment_count = int(equip_raw) if equip_raw else None
            if room_type not in ("theory", "lab"):
                raise ValueError(f"room_type must be 'theory' or 'lab', got '{room_type}'")
        except (KeyError, ValueError, RoomNameError) as ex:
            errors.append(f"Row {i}: {ex}")
            continue
        parsed_rows.append({
            "name": name,
            "room_type": room_type,
            "capacity": capacity,
            "equipment_count": equipment_count,
        })

    if not parsed_rows:
        return {"created": 0, "updated": 0}, errors

    existing_by_name = {r.name: r for r in Room.query.all()}
    pending_new_by_name = {}
    new_rooms = []
    created, updated = 0, 0

    for item in parsed_rows:
        existing = existing_by_name.get(item["name"])
        if existing is not None:
            existing.room_type = item["room_type"]
            existing.capacity = item["capacity"]
            existing.equipment_count = item["equipment_count"]
            updated += 1
        elif item["name"] in pending_new_by_name:
            pending_row = pending_new_by_name[item["name"]]
            pending_row["room_type"] = item["room_type"]
            pending_row["capacity"] = item["capacity"]
            pending_row["equipment_count"] = item["equipment_count"]
            updated += 1
        else:
            room_row = {
                "name": item["name"],
                "room_type": item["room_type"],
                "capacity": item["capacity"],
                "equipment_count": item["equipment_count"],
            }
            pending_new_by_name[item["name"]] = room_row
            new_rooms.append(room_row)
            created += 1

    if new_rooms:
        db.session.execute(db.insert(Room).values(new_rooms))
    db.session.commit()
    return {"created": created, "updated": updated}, errors


def import_workload_csv(file_storage, cfg):
    text = file_storage.read().decode("utf-8-sig")
    reader = csv.DictReader(io.StringIO(text))

    counts = defaultdict(int)
    errors = []
    parsed_rows = []

    required = ["program", "year_label", "section", "total_students", "faculty_name",
                "subject_code", "subject_name", "session_type", "periods_per_week", "block_length"]

    for i, row in enumerate(reader, start=2):
        missing = [c for c in required if c not in row or row[c] is None or row[c].strip() == ""]
        if missing:
            errors.append(f"Row {i}: missing/empty column(s): {', '.join(missing)}")
            continue
        try:
            program_name = row["program"].strip()
            year_label = row["year_label"].strip()
            section_name = row["section"].strip()
            total_students = int(row["total_students"])
            faculty_name = row["faculty_name"].strip()
            faculty_type = (row.get("faculty_type") or "regular").strip() or "regular"
            subject_code = row["subject_code"].strip()
            subject_name = row["subject_name"].strip()
            session_type = row["session_type"].strip().lower()
            credits = int(row.get("credits") or 3)
            periods_per_week = int(row["periods_per_week"])
            block_length = int(row["block_length"])
            if session_type not in ("theory", "practical"):
                raise ValueError(f"session_type must be 'theory' or 'practical', got '{session_type}'")
            if block_length < 1 or block_length > periods_per_week:
                raise ValueError(f"block_length ({block_length}) can't exceed periods_per_week ({periods_per_week})")
        except ValueError as ex:
            errors.append(f"Row {i}: {ex}")
            continue
        parsed_rows.append({
            "program_name": program_name,
            "year_label": year_label,
            "section_name": section_name,
            "total_students": total_students,
            "faculty_name": faculty_name,
            "faculty_type": faculty_type,
            "subject_code": subject_code,
            "subject_name": subject_name,
            "session_type": session_type,
            "credits": credits,
            "periods_per_week": periods_per_week,
            "block_length": block_length,
        })

    if not parsed_rows:
        return dict(counts), errors

    # Pre-load existing entities in 1 bulk SELECT per table.
    programs = {p.name: p for p in Program.query.all()}
    faculty = {f.name: f for f in Faculty.query.all()}
    enrollments = {(e.program_id, e.year_label): e for e in Enrollment.query.all()}
    sections = {(s.enrollment_id, s.name): s for s in Section.query.all()}
    lab_groups_by_section = defaultdict(list)
    for lg in LabGroup.query.all():
        lab_groups_by_section[lg.section_id].append(lg)
    subjects = {(sub.enrollment_id, sub.code): sub for sub in Subject.query.all()}

    existing_theory_keys = set()
    existing_practical_keys = set()
    for ta in TeachingAssignment.query.all():
        if ta.session_type == "theory":
            existing_theory_keys.add((ta.faculty_id, ta.subject_id, ta.section_id))
        else:
            existing_practical_keys.add((ta.faculty_id, ta.subject_id, ta.lab_group_id))

    # Tier 1: Deduplicated new Programs and Faculty -> 1 batch INSERT each
    new_prog_rows = []
    seen_new_progs = set()
    new_fac_rows = []
    seen_new_facs = set()
    for item in parsed_rows:
        pname = item["program_name"]
        if pname not in programs and pname not in seen_new_progs:
            seen_new_progs.add(pname)
            new_prog_rows.append({"name": pname})
        fname = item["faculty_name"]
        if fname not in faculty and fname not in seen_new_facs:
            seen_new_facs.add(fname)
            new_fac_rows.append({"name": fname, "faculty_type": item["faculty_type"]})

    for prog in _bulk_insert_returning(Program, new_prog_rows):
        programs[prog.name] = prog
        counts["programs"] += 1
    for fac in _bulk_insert_returning(Faculty, new_fac_rows):
        faculty[fac.name] = fac
        counts["faculty"] += 1

    # Tier 2: Deduplicated new Enrollments -> 1 batch INSERT
    new_enr_rows = []
    seen_new_enrs = set()
    for item in parsed_rows:
        prog = programs[item["program_name"]]
        ekey = (prog.id, item["year_label"])
        if ekey not in enrollments and ekey not in seen_new_enrs:
            seen_new_enrs.add(ekey)
            new_enr_rows.append({
                "program_id": prog.id,
                "year_label": item["year_label"],
                "total_students": 0,
            })
    for enr in _bulk_insert_returning(Enrollment, new_enr_rows):
        enrollments[(enr.program_id, enr.year_label)] = enr
        counts["enrollments"] += 1

    # Tier 3a: Deduplicated new Sections -> 1 batch INSERT
    new_sec_rows = []
    seen_new_secs = set()
    referenced_section_keys = []
    seen_ref_secs = set()
    for item in parsed_rows:
        prog = programs[item["program_name"]]
        enr = enrollments[(prog.id, item["year_label"])]
        skey = (enr.id, item["section_name"])
        if skey not in seen_ref_secs:
            seen_ref_secs.add(skey)
            referenced_section_keys.append(skey)
        if skey not in sections and skey not in seen_new_secs:
            seen_new_secs.add(skey)
            new_sec_rows.append({
                "enrollment_id": enr.id,
                "name": item["section_name"],
                "student_count": item["total_students"],
            })
            enr.total_students = (enr.total_students or 0) + item["total_students"]
    for sec in _bulk_insert_returning(Section, new_sec_rows):
        sections[(sec.enrollment_id, sec.name)] = sec
        counts["sections"] += 1

    # Tier 3b: Auto-generated LabGroups for sections without existing groups -> 1 batch INSERT
    new_lg_rows = []
    for skey in referenced_section_keys:
        sec = sections[skey]
        if not lab_groups_by_section.get(sec.id):
            n_groups = max(1, math.ceil(sec.student_count / cfg.max_lab_group_size))
            sizes = _split_evenly(sec.student_count, n_groups)
            for gi, size in enumerate(sizes, start=1):
                new_lg_rows.append({
                    "section_id": sec.id,
                    "name": f"{sec.name}-G{gi}",
                    "student_count": size,
                })
    for lg in _bulk_insert_returning(LabGroup, new_lg_rows):
        lab_groups_by_section[lg.section_id].append(lg)
        counts["lab_groups"] += 1

    # Tier 4: Deduplicated new Subjects -> 1 batch INSERT
    new_subj_rows = []
    seen_new_subjs = set()
    for item in parsed_rows:
        prog = programs[item["program_name"]]
        enr = enrollments[(prog.id, item["year_label"])]
        subkey = (enr.id, item["subject_code"])
        if subkey not in subjects and subkey not in seen_new_subjs:
            seen_new_subjs.add(subkey)
            new_subj_rows.append({
                "code": item["subject_code"],
                "name": item["subject_name"],
                "enrollment_id": enr.id,
                "credits": item["credits"],
            })
    for subj in _bulk_insert_returning(Subject, new_subj_rows):
        subjects[(subj.enrollment_id, subj.code)] = subj
        counts["subjects"] += 1

    # Tier 5: Deduplicated new TeachingAssignments -> 1 batch INSERT + 1 commit()
    new_assignment_rows = []
    for item in parsed_rows:
        prog = programs[item["program_name"]]
        enr = enrollments[(prog.id, item["year_label"])]
        sec = sections[(enr.id, item["section_name"])]
        subj = subjects[(enr.id, item["subject_code"])]
        fac = faculty[item["faculty_name"]]

        if item["session_type"] == "theory":
            tkey = (fac.id, subj.id, sec.id)
            if tkey not in existing_theory_keys:
                existing_theory_keys.add(tkey)
                new_assignment_rows.append({
                    "faculty_id": fac.id,
                    "subject_id": subj.id,
                    "session_type": "theory",
                    "section_id": sec.id,
                    "lab_group_id": None,
                    "periods_per_week": item["periods_per_week"],
                    "block_length": item["block_length"],
                })
                counts["assignments"] += 1
        else:
            for lg in lab_groups_by_section[sec.id]:
                pkey = (fac.id, subj.id, lg.id)
                if pkey not in existing_practical_keys:
                    existing_practical_keys.add(pkey)
                    new_assignment_rows.append({
                        "faculty_id": fac.id,
                        "subject_id": subj.id,
                        "session_type": "practical",
                        "section_id": None,
                        "lab_group_id": lg.id,
                        "periods_per_week": item["periods_per_week"],
                        "block_length": item["block_length"],
                    })
                    counts["assignments"] += 1

    if new_assignment_rows:
        db.session.execute(db.insert(TeachingAssignment).values(new_assignment_rows))
    db.session.commit()
    return dict(counts), errors
