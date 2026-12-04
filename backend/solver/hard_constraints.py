"""CP-SAT hard constraints (occupancy, hierarchy, specialization sync, consecutive, HN1, room capacity tiers)."""
import time

from backend.schedule_rules import (
    hn1_windows,
    overlap_count,
)


def _room_effective_capacity(room, rtype):
    if rtype == "lab" and getattr(room, "equipment_count", None) is not None:
        return min(room.capacity, room.equipment_count)
    return room.capacity


def apply_hard_constraints(model, sessions, time_options, y, is_spec_idx,
                           days, num_periods, break_after, max_consecutive,
                           rooms, locked_placements, locked_room, locked_fac,
                           locked_grp, locked_theory, locked_ids,
                           cohort_order, spec_section_union,
                           _locked_infeasible):
    for s_idx, sess in enumerate(sessions):
        if s_idx % 25 == 0:
            time.sleep(0)
        opts = time_options[s_idx]
        if not opts:
            if is_spec_idx[s_idx]:
                msg = (f"SPECIALIZATION_OVERLAP: specialization "
                       f"'{sess.get('spec_name', '?')}' "
                       f"(assignment {sess['assignment_id']}) has no legal "
                       f"day/period/room slot — check faculty availability, "
                       f"rooms, locked blocks, and participating-section "
                       f"occupancy.")
            else:
                msg = (f"'{sess['group_label']}' ({sess['subject_id']}) has no legal "
                       f"day/period/room slot at all — check faculty availability and room setup.")
            if locked_ids:
                msg += (f" Locked block(s) {sorted(locked_ids)} leave no feasible "
                        f"placement for assignment {sess['assignment_id']}.")
            return "INFEASIBLE", [], msg
        # H1: every session is placed at exactly one (day, start).
        model.AddExactlyOne(y[(s_idx, d, st)] for (d, st) in opts)

    # ---- Resource occupancy expressions per (resource, day, period) ----
    fac_occ = {}
    group_occ = {}
    type_occ = {"theory": {}, "practical": {}}
    for s_idx, sess in enumerate(sessions):
        fid = sess["faculty_id"]
        gk = sess["group_key"]
        ln = sess["length"]
        stype = sess["session_type"]
        for (d, start) in time_options[s_idx]:
            var = y[(s_idx, d, start)]
            for p in range(start, start + ln):
                fac_occ.setdefault((fid, d, p), []).append(var)
                group_occ.setdefault((gk, d, p), []).append(var)
                type_occ.setdefault(stype, {}).setdefault((d, p), []).append((s_idx, var))

    # H5: Hall capacity-tier room availability per (room_type, day, period).
    for rtype, sess_type in (("theory", "theory"), ("lab", "practical")):
        rlist = [r for r in rooms if getattr(r, "room_type", None) == rtype]
        if not rlist:
            continue
        caps = sorted({_room_effective_capacity(r, rtype) for r in rlist}, reverse=True)
        dp_map = type_occ.get(sess_type, {})
        for idx_c, cap_thresh in enumerate(caps):
            min_req = (caps[idx_c + 1] + 1) if idx_c + 1 < len(caps) else 0
            rooms_ge = [r for r in rlist if _room_effective_capacity(r, rtype) >= cap_thresh]
            for (d, p), sv_list in dp_map.items():
                locked_cnt = sum(1 for r in rooms_ge if (r.id, d, p) in locked_room) if locked_placements else 0
                avail_rooms = len(rooms_ge) - locked_cnt
                terms = [var for (s_idx, var) in sv_list if sessions[s_idx]["group_size"] >= min_req]
                if avail_rooms <= 0:
                    for var in terms:
                        model.Add(var == 0)
                elif len(terms) > avail_rooms:
                    model.Add(sum(terms) <= avail_rooms)

    # H6: faculty no-overlap
    for vlist in fac_occ.values():
        if len(vlist) > 1:
            model.AddAtMostOne(vlist)

    # H7: group no-overlap
    for vlist in group_occ.values():
        if len(vlist) > 1:
            model.AddAtMostOne(vlist)

    # ---- Section <-> its lab groups must never overlap (H8) ----
    parent_of = {}
    for sess in sessions:
        if sess.get("parent_section_key"):
            parent_of[sess["group_key"]] = sess["parent_section_key"]
    for child_key, parent_key in parent_of.items():
        dp_keys = {k[1:] for k in group_occ if k[0] == child_key} & {k[1:] for k in group_occ if k[0] == parent_key}
        for (d, p) in dp_keys:
            child_vars = group_occ[(child_key, d, p)]
            parent_vars = group_occ[(parent_key, d, p)]
            model.Add(sum(child_vars) + sum(parent_vars) <= 1)

    # ---- Phase 6F: specialization synchronization + section occupancy ----
    if cohort_order:
        for enr, order in cohort_order.items():
            for i, per_spec in order.items():
                lengths = {sessions[gidx]["length"] for gidx in per_spec.values()}
                if len(lengths) != 1:
                    return ("INFEASIBLE", [],
                            f"SPECIALIZATION_SYNC: block lengths differ within "
                            f"cohort {enr} session {i}: {sorted(lengths)}.")
                all_ds = set()
                for gidx in per_spec.values():
                    for (d, st) in time_options[gidx]:
                        all_ds.add((d, st))
                first_sid = sorted(per_spec, key=str)[0]
                first_gidx = per_spec[first_sid]
                for (d, st) in sorted(all_ds):
                    v_first = y.get((first_gidx, d, st))
                    for sid in sorted(per_spec, key=str)[1:]:
                        gidx = per_spec[sid]
                        v_other = y.get((gidx, d, st))
                        if v_first is None and v_other is None:
                            continue
                        if v_first is None:
                            model.Add(v_other == 0)
                        elif v_other is None:
                            model.Add(v_first == 0)
                        else:
                            model.Add(v_first == v_other)

        for enr, order in cohort_order.items():
            sids_sorted = sorted(order[0].keys(), key=str) if order else []
            if not sids_sorted:
                continue
            rep_by_i = {i: per_spec[sids_sorted[0]]
                        for i, per_spec in order.items()}
            sections_in_cohort = sorted(
                sec for sec, e in spec_section_union.items() if e == enr)
            rep_at_dp = {}
            for _i, rep_idx in rep_by_i.items():
                rep_len = sessions[rep_idx]["length"]
                for (od, st) in time_options[rep_idx]:
                    rv = y[(rep_idx, od, st)]
                    for p in range(st, st + rep_len):
                        rep_at_dp.setdefault((od, p), []).append(rv)

            for (d, p), covering in rep_at_dp.items():
                if len(covering) > 1:
                    model.AddAtMostOne(covering)

            lab_parent = {}
            for child_key, parent_key in parent_of.items():
                if parent_key.startswith("section:"):
                    try:
                        pid = int(parent_key.split(":", 1)[1])
                    except (ValueError, IndexError):
                        continue
                    lab_parent[child_key] = pid
            for sec_id in sections_in_cohort:
                sec_key = f"section:{sec_id}"
                for (d, p), cohort_vars in rep_at_dp.items():
                    sec_vars = group_occ.get((sec_key, d, p), [])
                    if sec_vars:
                        model.Add(sum(sec_vars) + sum(cohort_vars) <= 1)
                    for lab_key, pid in lab_parent.items():
                        if pid != sec_id:
                            continue
                        lab_vars = group_occ.get((lab_key, d, p), [])
                        if lab_vars:
                            model.Add(sum(lab_vars) + sum(cohort_vars) <= 1)

    # ---- Faculty consecutive-teaching / break constraint (H12) ----
    if max_consecutive and max_consecutive > 0:
        window = max_consecutive + 1
        fac_ids = {sess["faculty_id"] for sess in sessions}
        for fid in fac_ids:
            for d in days:
                for p0 in range(0, num_periods - window + 1):
                    terms = []
                    for p in range(p0, p0 + window):
                        terms.extend(fac_occ.get((fid, d, p), []))
                    locked_n = sum(
                        1 for p in range(p0, p0 + window)
                        if (fid, d, p) in locked_fac) if locked_placements else 0
                    if terms:
                        if locked_n:
                            model.Add(sum(terms) + locked_n <= max_consecutive)
                        elif len(terms) > max_consecutive:
                            model.Add(sum(terms) <= max_consecutive)
                    elif locked_n > max_consecutive:
                        return _locked_infeasible(
                            f"locked blocks exceed the consecutive-teaching "
                            f"limit for faculty {fid} on {d}.")

    # ---- HN1: max two consecutive theory periods per section per day ----
    theory_by_section = {}
    for s_idx, sess in enumerate(sessions):
        if sess["session_type"] != "theory":
            continue
        if is_spec_idx[s_idx]:
            continue
        theory_by_section.setdefault(sess["group_key"], []).append(s_idx)

    spec_theory_rep = {}
    if cohort_order:
        for enr, order in cohort_order.items():
            sids_sorted = sorted(order[0].keys(), key=str) if order else []
            if not sids_sorted:
                continue
            sections_in_cohort = [sec for sec, e in spec_section_union.items()
                                  if e == enr]
            for _i, per_spec in order.items():
                rep_idx = per_spec[sids_sorted[0]]
                if sessions[rep_idx]["session_type"] != "theory":
                    continue
                rep_len = sessions[rep_idx]["length"]
                for sec_id in sections_in_cohort:
                    spec_theory_rep.setdefault((enr, sec_id), []).append(
                        (rep_idx, rep_len))

    wins = hn1_windows(num_periods, break_after)
    for sec_key in sorted(theory_by_section, key=str):
        for d in days:
            for window in wins:
                terms = []
                for s_idx in theory_by_section[sec_key]:
                    length = sessions[s_idx]["length"]
                    for (od, start) in time_options[s_idx]:
                        if od != d:
                            continue
                        coeff = overlap_count(start, length, window)
                        if coeff:
                            terms.append(coeff * y[(s_idx, od, start)])
                if sec_key.startswith("section:"):
                    try:
                        _sid = int(sec_key.split(":", 1)[1])
                    except (ValueError, IndexError):
                        _sid = None
                    if _sid is not None:
                        _enr = spec_section_union.get(_sid)
                        if _enr is not None:
                            for (rep_idx, rep_len) in spec_theory_rep.get(
                                    (_enr, _sid), []):
                                for (od, start) in time_options[rep_idx]:
                                    if od != d:
                                        continue
                                    coeff = overlap_count(start, rep_len, window)
                                    if coeff:
                                        terms.append(
                                            coeff * y[(rep_idx, od, start)])
                locked_n = sum(
                    1 for p in window
                    if (sec_key, d, p) in locked_theory) if locked_placements else 0
                if terms:
                    if locked_n:
                        model.Add(sum(terms) + locked_n <= 2)
                    else:
                        model.Add(sum(terms) <= 2)
                elif locked_n > 2:
                    return _locked_infeasible(
                        f"locked theory blocks violate MAX_TWO_THEORY "
                        f"({sec_key} on {d}, periods {list(window)}).")

    if spec_theory_rep:
        covered_secs = set(theory_by_section)
        for (_enr, sec_id), reps in sorted(spec_theory_rep.items()):
            sec_key = f"section:{sec_id}"
            if sec_key in covered_secs:
                continue
            for d in days:
                for window in wins:
                    terms = []
                    for (rep_idx, rep_len) in reps:
                        for (od, start) in time_options[rep_idx]:
                            if od != d:
                                continue
                            coeff = overlap_count(start, rep_len, window)
                            if coeff:
                                terms.append(coeff * y[(rep_idx, od, start)])
                    locked_n = sum(
                        1 for p in window
                        if (sec_key, d, p) in locked_theory) if locked_placements else 0
                    if terms:
                        if locked_n:
                            model.Add(sum(terms) + locked_n <= 2)
                        else:
                            model.Add(sum(terms) <= 2)
                    elif locked_n > 2:
                        return _locked_infeasible(
                            f"locked theory blocks violate MAX_TWO_THEORY "
                            f"({sec_key} on {d}, periods {list(window)}).")
    return None
