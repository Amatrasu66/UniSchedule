"""CSV import: rooms.csv and workload.csv -> DB records (batched O(1) round-trips)."""
import csv
import io
import math
import re
from collections import defaultdict

from backend.models import (
    db,
    Room,
    Faculty,
    FacultyPreference,
    Program,
    Enrollment,
    Section,
    LabGroup,
    Subject,
    TeachingAssignment,
    ScheduledClass,
    LockedBlock,
    Specialization,
    SpecializationMembership,
    SpecializationSlot,
)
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


def _parse_lab_group_spec(raw_val: str):
    """Parse optional lab_group column: '', 'all', or ('group', 1-based-index)."""
    val = (raw_val or "").strip().upper()
    if not val:
        return ("fanout", None)
    if val == "ALL":
        return ("all", None)
    m = re.fullmatch(r"GP?(\d+)", val)
    if m:
        idx = int(m.group(1))
        if idx >= 1:
            return ("group", idx)
    raise ValueError(
        f"lab_group must be blank, 'G1'/'G2' (or 'GP1'/'GP2'), or 'all', got '{raw_val}'"
    )


def _wipe_workload_tables():
    """Clear existing schedule and workload tables in FK-safe order."""
    ScheduledClass.query.delete()
    LockedBlock.query.delete()
    TeachingAssignment.query.delete()
    SpecializationSlot.query.delete()
    SpecializationMembership.query.delete()
    Specialization.query.delete()
    FacultyPreference.query.delete()
    Subject.query.delete()
    LabGroup.query.delete()
    Section.query.delete()
    Enrollment.query.delete()
    Program.query.delete()
    Faculty.query.delete()
    db.session.flush()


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


def import_workload_csv(file_storage, cfg, replace=False):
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
            faculty_type = (row.get("faculty_type") or "").strip() or "regular"
            subject_code = row["subject_code"].strip()
            subject_name = row["subject_name"].strip()
            session_type = row["session_type"].strip().lower()
            periods_per_week = int(row["periods_per_week"])
            block_length = int(row["block_length"])
            credits_raw = (row.get("credits") or "").strip()
            if credits_raw:
                credits = int(credits_raw)
            else:
                credits = 1 if session_type == "practical" else (periods_per_week or 3)
            lab_group_mode, lab_group_idx = _parse_lab_group_spec(row.get("lab_group"))
            elective_raw = (row.get("elective") or "").strip().lower()
            is_elective = elective_raw in ("yes", "true", "1")
            if session_type not in ("theory", "practical"):
                raise ValueError(f"session_type must be 'theory' or 'practical', got '{session_type}'")
            if block_length < 1 or block_length > periods_per_week:
                raise ValueError(f"block_length ({block_length}) can't exceed periods_per_week ({periods_per_week})")
        except ValueError as ex:
            errors.append(f"Row {i}: {ex}")
            continue
        parsed_rows.append({
            "row_num": i,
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
            "lab_group_mode": lab_group_mode,
            "lab_group_idx": lab_group_idx,
            "is_elective": is_elective,
        })

    if not parsed_rows:
        return dict(counts), errors

    if replace:
        _wipe_workload_tables()

    # Pre-load existing entities in 1 bulk SELECT per table.
    programs = {p.name: p for p in Program.query.all()}
    faculty = {f.name: f for f in Faculty.query.all()}
    enrollments = {(e.program_id, e.year_label): e for e in Enrollment.query.all()}
    sections = {(s.enrollment_id, s.name): s for s in Section.query.all()}
    lab_groups_by_section = defaultdict(list)
    for lg in LabGroup.query.all():
        lab_groups_by_section[lg.section_id].append(lg)
    subjects = {(sub.enrollment_id, sub.code): sub for sub in Subject.query.all()}
    specializations = {(sp.enrollment_id, sp.name): sp for sp in Specialization.query.all()}
    existing_spec_memberships = {
        (m.specialization_id, m.section_id)
        for m in SpecializationMembership.query.all()
    }

    existing_theory_keys = set()
    existing_practical_lg_keys = set()
    existing_practical_all_keys = set()
    existing_spec_keys = set()
    for ta in TeachingAssignment.query.all():
        if ta.specialization_id is not None:
            existing_spec_keys.add((ta.faculty_id, ta.subject_id, ta.session_type, ta.specialization_id))
        elif ta.session_type == "theory":
            existing_theory_keys.add((ta.faculty_id, ta.subject_id, ta.section_id))
        elif ta.lab_group_id is not None:
            existing_practical_lg_keys.add((ta.faculty_id, ta.subject_id, ta.lab_group_id))
        else:
            existing_practical_all_keys.add((ta.faculty_id, ta.subject_id, ta.section_id))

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
    # Non-elective rows always create a core Section; elective practical rows
    # with total_students > max_lab_group_size also get a Section + LabGroups
    # so large elective labs split into <=40-student lab groups.
    new_sec_rows = []
    seen_new_secs = set()
    referenced_section_keys = []
    seen_ref_secs = set()
    for item in parsed_rows:
        needs_lab_split = (
            item["is_elective"]
            and item["session_type"] == "practical"
            and item["lab_group_mode"] == "fanout"
        )
        if item["is_elective"] and not needs_lab_split:
            continue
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
            if not item["is_elective"]:
                enr.total_students = (enr.total_students or 0) + item["total_students"]
    for sec in _bulk_insert_returning(Section, new_sec_rows):
        sections[(sec.enrollment_id, sec.name)] = sec
        counts["sections"] += 1

    # Group sections by enrollment_id for linking elective specializations.
    sections_by_enrollment = defaultdict(list)
    for (eid, _sname), sec in sections.items():
        sections_by_enrollment[eid].append(sec)

    # Ensure any enrollment that ONLY has elective rows still has a parent Section
    # so SpecializationMembership has at least one section to link to.
    fallback_sec_rows = []
    seen_fallback_eids = set()
    for item in parsed_rows:
        if not item["is_elective"]:
            continue
        prog = programs[item["program_name"]]
        enr = enrollments[(prog.id, item["year_label"])]
        if not sections_by_enrollment.get(enr.id) and enr.id not in seen_fallback_eids:
            seen_fallback_eids.add(enr.id)
            fallback_sec_rows.append({
                "enrollment_id": enr.id,
                "name": "All",
                "student_count": max(1, item["total_students"]),
            })
            enr.total_students = (enr.total_students or 0) + max(1, item["total_students"])
    for sec in _bulk_insert_returning(Section, fallback_sec_rows):
        sections[(sec.enrollment_id, sec.name)] = sec
        sections_by_enrollment[sec.enrollment_id].append(sec)
        counts["sections"] += 1

    # Tier 3b: Auto-generated LabGroups for non-elective sections -> 1 batch INSERT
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

    # Tier 3c: Deduplicated elective Specializations & Memberships -> batch INSERT
    new_spec_rows = []
    seen_new_specs = set()
    spec_student_totals = {}
    for item in parsed_rows:
        if not item["is_elective"]:
            continue
        prog = programs[item["program_name"]]
        enr = enrollments[(prog.id, item["year_label"])]
        spkey = (enr.id, item["section_name"])
        spec_student_totals.setdefault(spkey, max(1, item["total_students"]))
        if spkey not in specializations and spkey not in seen_new_specs:
            seen_new_specs.add(spkey)
            new_spec_rows.append({
                "name": item["section_name"],
                "enrollment_id": enr.id,
                "session_type": item["session_type"],
                "block_length": item["block_length"],
                "periods_per_week": item["periods_per_week"],
            })
    for sp in _bulk_insert_returning(Specialization, new_spec_rows):
        specializations[(sp.enrollment_id, sp.name)] = sp
        counts["specializations"] += 1

    new_membership_rows = []
    for spkey, total_stu in spec_student_totals.items():
        sp = specializations[spkey]
        parent_secs = sorted(sections_by_enrollment.get(sp.enrollment_id, []), key=lambda s: s.id)
        if not parent_secs:
            continue
        already_linked = any((sp.id, ps.id) in existing_spec_memberships for ps in parent_secs)
        if already_linked:
            continue
        shares = _split_evenly(total_stu, len(parent_secs))
        for ps, share in zip(parent_secs, shares):
            if share <= 0:
                continue
            existing_spec_memberships.add((sp.id, ps.id))
            new_membership_rows.append({
                "specialization_id": sp.id,
                "section_id": ps.id,
                "student_count": share,
            })
    if new_membership_rows:
        db.session.execute(db.insert(SpecializationMembership).values(new_membership_rows))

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
        subj = subjects[(enr.id, item["subject_code"])]
        fac = faculty[item["faculty_name"]]

        if item["is_elective"]:
            needs_lab_split = (
                item["session_type"] == "practical"
                and item["lab_group_mode"] == "fanout"
            )
            if not needs_lab_split:
                sp = specializations[(enr.id, item["section_name"])]
                skey = (fac.id, subj.id, item["session_type"], sp.id)
                if skey not in existing_spec_keys:
                    existing_spec_keys.add(skey)
                    new_assignment_rows.append({
                        "faculty_id": fac.id,
                        "subject_id": subj.id,
                        "session_type": item["session_type"],
                        "section_id": None,
                        "lab_group_id": None,
                        "specialization_id": sp.id,
                        "periods_per_week": item["periods_per_week"],
                        "block_length": item["block_length"],
                    })
                    counts["assignments"] += 1
                continue

        sec = sections[(enr.id, item["section_name"])]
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
                    "specialization_id": None,
                    "periods_per_week": item["periods_per_week"],
                    "block_length": item["block_length"],
                })
                counts["assignments"] += 1
        elif item["lab_group_mode"] == "all":
            akey = (fac.id, subj.id, sec.id)
            if akey not in existing_practical_all_keys:
                existing_practical_all_keys.add(akey)
                new_assignment_rows.append({
                    "faculty_id": fac.id,
                    "subject_id": subj.id,
                    "session_type": "practical",
                    "section_id": sec.id,
                    "lab_group_id": None,
                    "specialization_id": None,
                    "periods_per_week": item["periods_per_week"],
                    "block_length": item["block_length"],
                })
                counts["assignments"] += 1
        elif item["lab_group_mode"] == "group":
            groups = sorted(lab_groups_by_section[sec.id], key=lambda g: g.name)
            idx = item["lab_group_idx"]
            target_lg = next(
                (g for g in groups if g.name.upper().endswith(f"-G{idx}")),
                groups[idx - 1] if 1 <= idx <= len(groups) else None,
            )
            if target_lg is None:
                errors.append(
                    f"Row {item['row_num']}: lab_group G{idx} does not exist for section '{sec.name}' "
                    f"(only {len(groups)} lab group(s) generated)"
                )
                continue
            pkey = (fac.id, subj.id, target_lg.id)
            if pkey not in existing_practical_lg_keys:
                existing_practical_lg_keys.add(pkey)
                new_assignment_rows.append({
                    "faculty_id": fac.id,
                    "subject_id": subj.id,
                    "session_type": "practical",
                    "section_id": None,
                    "lab_group_id": target_lg.id,
                    "specialization_id": None,
                    "periods_per_week": item["periods_per_week"],
                    "block_length": item["block_length"],
                })
                counts["assignments"] += 1
        else:
            for lg in lab_groups_by_section[sec.id]:
                pkey = (fac.id, subj.id, lg.id)
                if pkey not in existing_practical_lg_keys:
                    existing_practical_lg_keys.add(pkey)
                    new_assignment_rows.append({
                        "faculty_id": fac.id,
                        "subject_id": subj.id,
                        "session_type": "practical",
                        "section_id": None,
                        "lab_group_id": lg.id,
                        "specialization_id": None,
                        "periods_per_week": item["periods_per_week"],
                        "block_length": item["block_length"],
                    })
                    counts["assignments"] += 1

    if new_assignment_rows:
        db.session.execute(db.insert(TeachingAssignment).values(new_assignment_rows))
    db.session.commit()
    return dict(counts), errors
