"""CP-SAT solver orchestration and status mapping."""
import gc
import itertools
import math
import os
import sys
import time
from ortools.sat.python import cp_model

from backend.schedule_rules import (
    check_block_geometry,
    check_break_geometry,
    check_day_known,
    check_faculty_consecutive,
    check_max_two_theory,
    check_room_compatible,
    is_faculty_available,
    max_run_length,
    overlap_count,
)

from backend.solver.variables import (
    _expand_spec_sessions,
    _is_spec_assignment,
    _locked_occupancy,
    _residual_assignments,
    compatible_rooms,
    expand_sessions,
    valid_starts,
)
from backend.solver.hard_constraints import apply_hard_constraints
from backend.solver.soft_objectives import (
    build_objective,
    normalize_preferred_rooms,
    preferred_room_penalty,
)


def _assign_rooms_to_slots(sessions, chosen_times, rooms_ok_by_session,
                           rooms, locked_room, preferred_theory_rooms):
    """Stage 2: assign an exact compatible room to each scheduled (day, start).

    Tries fast greedy matching first when no preferred_theory_rooms are active;
    falls back to a tiny CP-SAT room-only solve (fixed time slots) if needed
    or to optimize preferred_theory_rooms.
    """
    preferred_map = normalize_preferred_rooms(preferred_theory_rooms, rooms)

    if not preferred_map:
        busy = set(locked_room)
        assigned = {}
        order = sorted(
            range(len(sessions)),
            key=lambda idx: (-sessions[idx]["group_size"], -sessions[idx]["length"], idx),
        )
        ok = True
        for s_idx in order:
            d, start = chosen_times[s_idx]
            ln = sessions[s_idx]["length"]
            # Prefer smallest fitting room so larger rooms stay free for larger cohorts
            candidates = sorted(
                rooms_ok_by_session[s_idx],
                key=lambda r: (r.capacity, r.id),
            )
            picked = None
            for r in candidates:
                if not any((r.id, d, p) in busy for p in range(start, start + ln)):
                    picked = r.id
                    for p in range(start, start + ln):
                        busy.add((r.id, d, p))
                    break
            if picked is None:
                ok = False
                break
            assigned[s_idx] = picked
        if ok:
            return assigned

    # Tiny CP-SAT room-only subproblem with fixed time slots (~0.01s).
    rm_model = cp_model.CpModel()
    z = {}
    room_dp = {}
    for s_idx, sess in enumerate(sessions):
        d, start = chosen_times[s_idx]
        ln = sess["length"]
        vars_s = []
        for r in rooms_ok_by_session[s_idx]:
            if any((r.id, d, p) in locked_room for p in range(start, start + ln)):
                continue
            v = rm_model.NewBoolVar("")
            z[(s_idx, r.id)] = v
            vars_s.append(v)
            for p in range(start, start + ln):
                room_dp.setdefault((r.id, d, p), []).append(v)
        if not vars_s:
            return None
        rm_model.AddExactlyOne(vars_s)
    for vlist in room_dp.values():
        if len(vlist) > 1:
            rm_model.AddAtMostOne(vlist)
    if preferred_map:
        obj = []
        for (s_idx, rid), v in z.items():
            pen = preferred_room_penalty(sessions[s_idx], rid, preferred_map)
            if pen:
                obj.append(pen * v)
        if obj:
            rm_model.Minimize(sum(obj))
    rm_solver = cp_model.CpSolver()
    rm_solver.parameters.num_search_workers = 1
    rm_solver.parameters.max_time_in_seconds = 5.0
    if rm_solver.Solve(rm_model) not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        return None
    assigned = {}
    for (s_idx, rid), v in z.items():
        if rm_solver.Value(v) == 1:
            assigned[s_idx] = rid
    return assigned


def run_scheduler(assignments, rooms, faculty_unavailable, days, num_periods,
                   break_after, max_consecutive, time_limit_seconds=30,
                   locked_placements=None, specialization_data=None,
                   preferred_theory_rooms=None, faculty_preferences=None):
    """
    faculty_unavailable: dict faculty_id -> set of "day:period" strings
    locked_placements: optional list of fixed dicts, each with
        {locked_block_id, assignment_id, day, start_period, length,
         room_id, faculty_id, session_type, group_key, parent_section_key}.
        They enter occupancy BEFORE solving: conflicting normal candidates
        are pruned and CP-SAT constraints count locked periods as constants.
        Locked rows are never moved, never re-emitted in `placements`.
    specialization_data: optional {spec_id: {enrollment_id, section_ids,
        total_students, session_type, name}} for Phase 6F synchronized
        cohorts. Spec assignments (TeachingAssignment.specialization_id set)
        expand via membership totals; empty specs (no sections/total 0)
        produce no sessions. Cohorts synchronize explicitly (equal day/start
        per session index); section occupancy counts once per cohort;
        HN1 counts spec theory once per section. When None/empty the
        encoding is identical to Phase 6E.
    preferred_theory_rooms: optional {section_id: room_id} home-room map
        (Phase 6I). Adds a strictly subordinate soft objective term that
        prefers a section's whole-section theory sessions in its mapped
        room. Never a constraint: candidate domains and every hard rule
        are unchanged, so feasibility is identical with or without the
        map. When None/empty the encoding (and optimum) is identical to
        the no-preference solver.
    faculty_preferences: optional iterable of duck-typed preference rows
        (Phase 6J: FacultyPreference ORM rows, dicts, or namespaces with
        faculty_id/kind/days/start_period/end_period/enabled). Only
        TIME_WINDOW and DAY_OFF_PREFERENCE rows survive normalization;
        each session placement violating its faculty's surviving prefs
        costs one soft penalty unit (binary per session, capped). Never
        a constraint: domains and hard rules are unchanged, so
        feasibility is identical with or without prefs. Specialization
        sessions score through their own faculty like any other session:
        cohort synchronization is enforced by hard equality constraints,
        so the penalty can only rank synchronized alternatives, never
        desynchronize them. Locked placements are constants (never
        variables) and are unaffected. When None/empty the model is
        identical to the Phase 6I solver (same scale, same optimum).
    Returns: (status_str, list_of_placements) where each placement is
             {assignment_id, seq, day, start_period, length, room_id}
             or (status_str, []) / (status_str, None) with a message on failure.
    """
    locked_placements = list(locked_placements or [])
    locked_ids = [lb.get("locked_block_id") for lb in locked_placements
                  if lb.get("locked_block_id") is not None]

    def _locked_infeasible(reason):
        suffix = (f" Locked block(s) {sorted(locked_ids)} make the schedule "
                  f"impossible: {reason}" if locked_ids else f" {reason}")
        return ("INFEASIBLE", [],
                "No valid timetable could be found with the current data and "
                "constraints. Try adding more rooms, relaxing faculty availability, "
                "or checking for faculty overloaded across too many sections."
                + suffix)

    # ---- Locked geometry / compatibility pre-check (re-validated here so
    # the solver never trusts unvalidated input) ----
    for lb in locked_placements:
        if not check_day_known(lb["day"], days).ok:
            return _locked_infeasible(
                f"locked block {lb.get('locked_block_id')} has unknown day "
                f"'{lb['day']}'.")
        if not check_block_geometry(lb["start_period"], lb["length"],
                                    num_periods).ok:
            return _locked_infeasible(
                f"locked block {lb.get('locked_block_id')} does not fit in "
                f"a {num_periods}-period day.")
        if not check_break_geometry(lb["start_period"], lb["length"],
                                    break_after).ok:
            return _locked_infeasible(
                f"locked block {lb.get('locked_block_id')} spans the break.")
    # ---- Locked-vs-locked self-conflict (two fixed blocks collide) ----
    _lr, _lf, _lg, _lp, _lt = _locked_occupancy(locked_placements)
    def _dup(cells):
        seen, dups = set(), set()
        for c in cells:
            if c in seen:
                dups.add(c)
            seen.add(c)
        return dups
    _all_room = [(lb["room_id"], lb["day"], p)
                 for lb in locked_placements if lb.get("room_id") is not None
                 for p in range(lb["start_period"], lb["start_period"] + lb["length"])]
    _all_fac = [(lb["faculty_id"], lb["day"], p)
                for lb in locked_placements if lb.get("faculty_id") is not None
                for p in range(lb["start_period"], lb["start_period"] + lb["length"])]
    _all_grp = [(lb["group_key"], lb["day"], p)
                for lb in locked_placements if lb.get("group_key")
                for p in range(lb["start_period"], lb["start_period"] + lb["length"])]
    if _dup(_all_room) or _dup(_all_fac) or _dup(_all_grp):
        return _locked_infeasible(
            "two locked blocks book the same room, faculty, or student "
            "group at the same time.")
    # Hierarchy among locked blocks: locked lab vs locked section theory.
    _locked_sec_theory = {(lb["group_key"], lb["day"], p)
                          for lb in locked_placements
                          if lb.get("session_type") == "theory"
                          and lb.get("group_key", "").startswith("section:")
                          for p in range(lb["start_period"],
                                         lb["start_period"] + lb["length"])}
    for lb in locked_placements:
        if lb.get("parent_section_key"):
            for p in range(lb["start_period"], lb["start_period"] + lb["length"]):
                if (lb["parent_section_key"], lb["day"], p) in _locked_sec_theory:
                    return _locked_infeasible(
                        "a locked lab practical overlaps a locked "
                        "whole-section theory class for its own section.")
    # Locked faculty availability + HN1/H12 self-violation.
    for lb in locked_placements:
        unavail = faculty_unavailable.get(lb.get("faculty_id"), set())
        if not is_faculty_available(unavail, lb["day"], lb["start_period"],
                                    lb["length"]):
            return _locked_infeasible(
                f"locked block {lb.get('locked_block_id')} falls in an "
                f"unavailable slot for its faculty.")
    _theory_by_sec_day = {}
    for (gkey, day, p) in _lt:
        _theory_by_sec_day.setdefault((gkey, day), set()).add(p)
    for (gkey, day), occ in _theory_by_sec_day.items():
        bad = check_max_two_theory(occ, num_periods, break_after, gkey, day)
        if bad:
            return _locked_infeasible(
                "locked theory blocks alone violate MAX_TWO_THEORY "
                f"({gkey} on {day}).")
    if max_consecutive and max_consecutive > 0:
        _fac_by_day = {}
        for (fid, day, p) in _lf:
            _fac_by_day.setdefault((fid, day), set()).add(p)
        for (fid, day), occ in _fac_by_day.items():
            if not check_faculty_consecutive(occ, max_consecutive,
                                             faculty_id=fid, day=day).ok:
                return _locked_infeasible(
                    f"locked blocks alone exceed the consecutive-teaching "
                    f"limit for faculty {fid} on {day}.")

    # ---- Demand subtraction: locked periods are already placed ----
    locked_periods = {}
    for lb in locked_placements:
        aid = lb.get("assignment_id")
        if aid is not None:
            locked_periods[aid] = locked_periods.get(aid, 0) + (lb["length"] or 0)
    for aid, total in locked_periods.items():
        match = next((a for a in assignments if getattr(a, "id", None) == aid), None)
        if match is None:
            return _locked_infeasible(
                f"locked block references missing assignment {aid}.")
        if total > (getattr(match, "periods_per_week", 0) or 0):
            return _locked_infeasible(
                f"locked periods ({total}) exceed assignment {aid} "
                f"periods/week ({match.periods_per_week}).")
    residual = assignments
    if locked_periods:
        residual, _ = _residual_assignments(assignments, locked_periods)
        if residual is None:
            return _locked_infeasible("locked periods exceed demand.")
        if not residual:
            return "OPTIMAL", [], None

    # ---- Phase 6F: split normal vs specialization assignments ----
    specialization_data = dict(specialization_data or {})
    normal_assignments = [a for a in residual if not _is_spec_assignment(a)]
    spec_assignments = [a for a in residual if _is_spec_assignment(a)]
    sessions = expand_sessions(normal_assignments)
    spec_sessions, spec_by_spec = _expand_spec_sessions(
        spec_assignments, specialization_data)
    # Active cohorts: enrollment -> [spec_ids with sessions].
    spec_cohorts = {}
    spec_section_union = {}  # section_id -> enrollment_id (one cohort per section)
    if spec_sessions:
        for sid, idxs in spec_by_spec.items():
            if not idxs:
                continue
            info = specialization_data.get(sid, {})
            enr = info.get("enrollment_id")
            spec_cohorts.setdefault(enr, []).append(sid)
            for sec in info.get("section_ids", []) or []:
                # Enrollment invariant is enforced at membership time; the
                # scheduler trusts it and maps each section to its cohort.
                spec_section_union.setdefault(sec, enr)
        # Sync feasibility: same session count + same (length, type) per index.
        for enr, sids in sorted(spec_cohorts.items(), key=lambda kv: str(kv[0])):
            sigs = {}
            for sid in sids:
                seq = [(spec_sessions[i]["length"],
                        spec_sessions[i]["session_type"])
                       for i in spec_by_spec.get(sid, [])]
                sigs[sid] = seq
            ref_sid = sorted(sids, key=str)[0]
            ref = sigs[ref_sid]
            for sid in sorted(sids, key=str)[1:]:
                if sigs[sid] != ref:
                    return ("INFEASIBLE", [],
                            f"SPECIALIZATION_SYNC: specialization {sid} demand "
                            f"{sigs[sid]} does not match cohort pattern {ref} "
                            f"in enrollment {enr}: all specializations must share "
                            f"identical session counts, block lengths, and session "
                            f"types.")
        # Per-cohort ordered session-index matrix for equality constraints:
        # cohort_order[enr] = {index_i: {spec_id: global_s_idx}}.
        # NOTE: spec_by_spec holds LOCAL indexes into spec_sessions; they
        # are converted to GLOBAL indexes after the combined list is built.
    cohort_order = {}
    num_normal = len(sessions)
    if spec_sessions and spec_cohorts:
        for enr, sids in spec_cohorts.items():
            sids_sorted = sorted(sids, key=str)
            n = len(spec_by_spec.get(sids_sorted[0], []))
            order = {}
            for i in range(n):
                per_spec = {}
                for sid in sids_sorted:
                    per_spec[sid] = num_normal + spec_by_spec[sid][i]
                order[i] = per_spec
            cohort_order[enr] = order
        # Convert per-spec lists to global indexes for later use.
        for sid in list(spec_by_spec.keys()):
            spec_by_spec[sid] = [num_normal + li for li in spec_by_spec[sid]]
    # Combined session list preserves 6E behavior when no specs exist.
    sessions = list(sessions) + list(spec_sessions)
    is_spec_idx = [False] * num_normal + [True] * len(spec_sessions)
    if not sessions:
        return "NO_SESSIONS", [], "No teaching assignments to schedule."

    locked_room, locked_fac, locked_group, locked_parent_fp, locked_theory = \
        _locked_occupancy(locked_placements)

    # ---- Fast O(N) pre-solve feasibility & capacity checks ----
    total_weekly_slots = len(days) * num_periods
    rooms_ok_by_session = []
    for s_idx, sess in enumerate(sessions):
        rooms_ok = compatible_rooms(sess, rooms)
        if not rooms_ok:
            if is_spec_idx[s_idx]:
                return ("INFEASIBLE", [],
                        f"SPECIALIZATION_CAPACITY: no compatible room exists "
                        f"for specialization '{sess.get('spec_name', '?')}' "
                        f"({sess['session_type']}, {sess['group_size']} students). "
                        f"Add a {'lab' if sess['session_type']=='practical' else 'theory'} "
                        f"room with enough capacity.")
            return "INFEASIBLE", [], (
                f"No compatible room exists for '{sess['group_label']}' "
                f"(subject {sess['subject_id']}, {sess['session_type']}, "
                f"{sess['group_size']} students). "
                f"Add a {'lab' if sess['session_type']=='practical' else 'theory'} "
                f"room with enough capacity."
            )
        rooms_ok_by_session.append(rooms_ok)

    theory_room_ids = {r.id for r in rooms if getattr(r, "room_type", None) == "theory"}
    lab_room_ids = {r.id for r in rooms if getattr(r, "room_type", None) == "lab"}
    locked_theory_rooms = sum(1 for (rid, _d, _p) in locked_room if rid in theory_room_ids)
    locked_lab_rooms = sum(1 for (rid, _d, _p) in locked_room if rid in lab_room_ids)
    lab_capacity = max(0, len(lab_room_ids) * total_weekly_slots - locked_lab_rooms)
    theory_capacity = max(0, len(theory_room_ids) * total_weekly_slots - locked_theory_rooms)

    locked_suffix = f" Locked block(s) {sorted(locked_ids)} were not moved." if locked_ids else ""

    lab_demand = sum(s["length"] for s in sessions if s["session_type"] == "practical")
    if lab_demand > 0 and lab_demand > lab_capacity:
        min_labs = math.ceil((lab_demand + locked_lab_rooms) / max(1, total_weekly_slots))
        return (
            "INFEASIBLE",
            [],
            f"Impossible to schedule: workload requires {lab_demand} lab periods, "
            f"but {len(lab_room_ids)} lab rooms only provide {lab_capacity} weekly slots "
            f"(need at least {min_labs} lab rooms, or reduce lab groups/demand)."
            + locked_suffix,
        )

    theory_demand = sum(s["length"] for s in sessions if s["session_type"] == "theory")
    if theory_demand > 0 and theory_demand > theory_capacity:
        min_theory = math.ceil((theory_demand + locked_theory_rooms) / max(1, total_weekly_slots))
        return (
            "INFEASIBLE",
            [],
            f"Impossible to schedule: workload requires {theory_demand} theory periods, "
            f"but {len(theory_room_ids)} theory rooms only provide {theory_capacity} weekly slots "
            f"(need at least {min_theory} theory rooms, or reduce theory demand)."
            + locked_suffix,
        )

    fac_demand = {}
    group_demand = {}
    group_labels = {}
    parent_by_child = {}
    for sess in sessions:
        fid = sess["faculty_id"]
        fac_demand[fid] = fac_demand.get(fid, 0) + sess["length"]
        gk = sess["group_key"]
        group_demand[gk] = group_demand.get(gk, 0) + sess["length"]
        group_labels.setdefault(gk, sess.get("group_label") or gk)
        if sess.get("parent_section_key"):
            parent_by_child[gk] = sess["parent_section_key"]

    for fid, req in fac_demand.items():
        unavail = faculty_unavailable.get(fid, set())
        blocked_count = sum(
            1 for d in days for p in range(num_periods)
            if f"{d}:{p}" in unavail or (fid, d, p) in locked_fac
        )
        avail = max(0, total_weekly_slots - blocked_count)
        if req > avail:
            return (
                "INFEASIBLE",
                [],
                f"Impossible to schedule: faculty #{fid} is assigned {req} periods/week, "
                f"exceeding their {avail} available weekly slots.",
            )

    for gk, req in group_demand.items():
        locked_g = sum(1 for (k, _d, _p) in locked_group if k == gk)
        avail = max(0, total_weekly_slots - locked_g)
        if req > avail:
            return (
                "INFEASIBLE",
                [],
                f"Impossible to schedule: '{group_labels[gk]}' is assigned {req} periods/week, "
                f"exceeding the {avail} available weekly slots.",
            )

    for child_gk, parent_gk in parent_by_child.items():
        combined = group_demand.get(child_gk, 0) + group_demand.get(parent_gk, 0)
        locked_both = len({
            (d, p) for (k, d, p) in locked_group if k in (child_gk, parent_gk)
        })
        avail = max(0, total_weekly_slots - locked_both)
        if combined > avail:
            parent_lbl = group_labels.get(parent_gk, parent_gk)
            return (
                "INFEASIBLE",
                [],
                f"Impossible to schedule: '{group_labels[child_gk]}' + '{parent_lbl}' "
                f"require {combined} non-overlapping periods/week, exceeding {avail} weekly slots.",
            )

    # Per (group_key, day) locked-theory period sets for HN1 pruning.
    locked_theory_day = {}
    for (gkey, day, p) in locked_theory:
        locked_theory_day.setdefault((gkey, day), set()).add(p)
    locked_fac_day = {}
    for (fid, day, p) in locked_fac:
        locked_fac_day.setdefault((fid, day), set()).add(p)

    model = cp_model.CpModel()

    y = {}
    time_options = [[] for _ in sessions]

    def _conflicts_locked_time(sess, day, start):
        length = sess["length"]
        spec_sections = sess.get("section_ids") or []
        for p in range(start, start + length):
            if (sess["faculty_id"], day, p) in locked_fac:
                return True
            if spec_sections:
                for sec_id in spec_sections:
                    if (f"section:{sec_id}", day, p) in locked_group:
                        return True
                    if (f"__parent__:section:{sec_id}", day, p) in locked_parent_fp:
                        return True
                continue
            if (sess["group_key"], day, p) in locked_group:
                return True
            parent = sess.get("parent_section_key")
            if parent and (parent, day, p) in _locked_sec_theory:
                return True
            if sess["session_type"] == "theory" and sess["group_key"].startswith("section:"):
                if (f"__parent__:{sess['group_key']}", day, p) in locked_parent_fp:
                    return True
        return False

    def _spec_hn1_prune(sess, day, start):
        if sess.get("session_type") != "theory":
            return False
        for sec_id in sess.get("section_ids", []) or []:
            combo = (set(locked_theory_day.get((f"section:{sec_id}", day), set()))
                     | set(range(start, start + sess["length"])))
            if check_max_two_theory(combo, num_periods, break_after,
                                    sess.get("group_label", "?"), day):
                return True
        return False

    for s_idx, sess in enumerate(sessions):
        if s_idx % 25 == 0:
            time.sleep(0)
        rooms_ok = rooms_ok_by_session[s_idx]
        starts = valid_starts(sess["length"], num_periods, break_after)
        if not starts:
            return "INFEASIBLE", [], (
                f"Session length {sess['length']} for '{sess['group_label']}' "
                f"doesn't fit in any day (num_periods={num_periods})."
            )
        unavail = faculty_unavailable.get(sess["faculty_id"], set())
        for day in days:
            for start in starts:
                if not is_faculty_available(unavail, day, start, sess["length"]):
                    continue
                if (locked_placements and sess["session_type"] == "theory"
                        and sess["group_key"].startswith("section:")):
                    combo = (set(locked_theory_day.get((sess["group_key"], day), set()))
                             | set(range(start, start + sess["length"])))
                    if check_max_two_theory(combo, num_periods, break_after,
                                            sess["group_label"], day):
                        continue
                if (locked_placements and is_spec_idx[s_idx]
                        and sess["session_type"] == "theory"):
                    if _spec_hn1_prune(sess, day, start):
                        continue
                if max_consecutive and max_consecutive > 0 and locked_placements:
                    fbase = set(locked_fac_day.get((sess["faculty_id"], day), set()))
                    fbase.update(range(start, start + sess["length"]))
                    if max_run_length(fbase) > max_consecutive:
                        continue
                if locked_placements:
                    if _conflicts_locked_time(sess, day, start):
                        continue
                    has_free_room = False
                    for r in rooms_ok:
                        if not any((r.id, day, p) in locked_room for p in range(start, start + sess["length"])):
                            has_free_room = True
                            break
                    if not has_free_room:
                        continue
                y[(s_idx, day, start)] = model.NewBoolVar("")
                time_options[s_idx].append((day, start))

    err = apply_hard_constraints(
        model, sessions, time_options, y, is_spec_idx,
        days, num_periods, break_after, max_consecutive,
        rooms, locked_placements, locked_room, locked_fac,
        locked_group, locked_theory, locked_ids,
        cohort_order, spec_section_union,
        _locked_infeasible,
    )
    if err is not None:
        del model, y
        gc.collect()
        return err

    build_objective(
        model, sessions, time_options, y, days, num_periods, faculty_preferences,
    )

    solver = cp_model.CpSolver()
    env_max_time = float(os.getenv("SOLVER_MAX_TIME_SECONDS", "45") or 45)
    effective_limit = (
        min(float(time_limit_seconds), env_max_time)
        if time_limit_seconds
        else env_max_time
    )
    solver.parameters.max_time_in_seconds = effective_limit
    num_workers = int(os.getenv("SOLVER_NUM_WORKERS", "1") or 1)
    solver.parameters.num_search_workers = max(1, num_workers)
    low_mem = os.getenv("SOLVER_LOW_MEMORY", "1").strip().lower() not in ("0", "false", "no")
    if solver.parameters.num_search_workers == 1 or low_mem:
        solver.parameters.linearization_level = 0

    t0 = time.monotonic()
    status = solver.Solve(model)
    elapsed = time.monotonic() - t0
    print(
        f"[solver] CP-SAT finished in {elapsed:.2f}s status={solver.StatusName(status)} "
        f"sessions={len(sessions)} workers={solver.parameters.num_search_workers} "
        f"limit={effective_limit}s",
        file=sys.stderr,
        flush=True,
    )

    if status == cp_model.INFEASIBLE:
        del model, solver, y
        gc.collect()
        msg = ("No valid timetable could be found with the current data and "
               "constraints. Try adding more rooms, relaxing faculty availability, "
               "or checking for faculty overloaded across too many sections.")
        if locked_ids:
            msg += (f" Locked block(s) {sorted(locked_ids)} are part of the "
                    f"conflict and were not moved.")
        return "INFEASIBLE", [], msg
    if status not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        del model, solver, y
        gc.collect()
        if status == cp_model.MODEL_INVALID:
            return ("MODEL_INVALID", [],
                    "The scheduling model was rejected by the solver. "
                    "Please try again; if the problem persists, contact support.")
        msg = ("The scheduler could not finish within the time limit, so no "
               "timetable was produced and feasibility is unknown. Try again "
               "(a longer run may succeed), reduce demand, or add "
               "rooms/faculty availability.")
        if locked_ids:
            msg += (f" Locked block(s) {sorted(locked_ids)} were not moved.")
        return "UNKNOWN", [], msg

    chosen_times = {}
    for s_idx in range(len(sessions)):
        for (d, start) in time_options[s_idx]:
            if solver.Value(y[(s_idx, d, start)]) == 1:
                chosen_times[s_idx] = (d, start)
                break

    status_str = "OPTIMAL" if status == cp_model.OPTIMAL else "FEASIBLE"
    del model, solver, y
    gc.collect()

    assigned_rooms = _assign_rooms_to_slots(
        sessions, chosen_times, rooms_ok_by_session,
        rooms, locked_room, preferred_theory_rooms,
    )
    if assigned_rooms is None:
        return ("INFEASIBLE", [],
                "No valid room assignment could be found for the scheduled time slots.")

    placements = []
    for s_idx, sess in enumerate(sessions):
        d, start = chosen_times[s_idx]
        placements.append({
            "assignment_id": sess["assignment_id"],
            "day": d,
            "start_period": start,
            "length": sess["length"],
            "room_id": assigned_rooms[s_idx],
        })
    return status_str, placements, None
