"""Domain routes: specializations."""
from flask import Blueprint, g, jsonify, request
from sqlalchemy import func

from backend import errors as error_contract
from backend.auth import VALID_ROLES, invite_supabase_user, require_role
from backend.helpers import StaleVersionError, parse_uuid_or_none
from backend.models import (
    AdminUser,
    Config,
    Enrollment,
    Faculty,
    LabGroup,
    Program,
    Room,
    ScheduledClass,
    Section,
    SolverRun,
    Subject,
    TeachingAssignment,
    UserProfile,
    db,
)
from backend.routes.common import (
    ApiError,
    TIMETABLE_VIEWS,
    _assignment_json,
    _cell_json,
    _config_json,
    _data,
    _faculty_json,
    _faculty_load_map,
    _get_config,
    _lane_rows_json,
    _optional_int,
    _require_str,
    _required_int,
    _room_json,
    _scheduled_class_json,
    _section_json,
    _view_title_json,
    register_blueprint_error_handlers,
)

specializations_bp = Blueprint("specializations", __name__, url_prefix="/api")
register_blueprint_error_handlers(specializations_bp)


def _spec_payload(spec_id):
    """Full schedule payload for one specialization (future frontend)."""
    from backend.models import (ScheduledClass, Specialization,
                                SpecializationMembership, SpecializationSlot,
                                TeachingAssignment)
    from backend import specializations as spec_svc
    spec = Specialization.query.get(spec_id)
    if not spec:
        return None
    mems = SpecializationMembership.query.filter_by(
        specialization_id=spec.id).all()
    slots = SpecializationSlot.query.filter_by(
        specialization_id=spec.id).order_by(
            SpecializationSlot.day, SpecializationSlot.start_period).all()
    assign_ids = [a.id for a in TeachingAssignment.query.filter_by(
        specialization_id=spec.id).all()]
    if assign_ids:
        classes = ScheduledClass.query.filter(
            ScheduledClass.assignment_id.in_(assign_ids)).order_by(
                ScheduledClass.day, ScheduledClass.start_period).all()
    else:
        classes = []
    out_classes = []
    for sc in classes:
        a = TeachingAssignment.query.get(sc.assignment_id)
        fac = a.faculty.name if a and a.faculty else "?"
        room = sc.room.name if sc.room else "?"
        subj = a.subject.name if a and a.subject else "?"
        out_classes.append({"id": sc.id, "assignment_id": sc.assignment_id,
                            "subject": subj, "faculty": fac, "room": room,
                            "faculty_id": a.faculty_id if a else None,
                            "room_id": sc.room_id, "day": sc.day,
                            "start_period": sc.start_period,
                            "length": sc.length, "slot_id": sc.slot_id,
                            "session_type": a.session_type if a else spec.session_type})
    return spec_svc.specialization_json(
        spec, memberships=mems, slots=slots, scheduled=out_classes,
        total=sum(m.student_count for m in mems))


@specializations_bp.route("/specializations", methods=["GET"])
@require_role("admin", "coordinator", "viewer")
def api_specializations_list():
    """READ: list specializations with memberships, slots, and schedule."""
    from backend.models import Specialization
    try:
        specs = Specialization.query.order_by(Specialization.id).all()
    except Exception:
        return jsonify({"specializations": []})
    return jsonify({"specializations": [_spec_payload(s.id) for s in specs]})


@specializations_bp.route("/specializations/<int:sid>", methods=["GET"])
@require_role("admin", "coordinator", "viewer")
def api_specialization_get(sid):
    payload = _spec_payload(sid)
    if payload is None:
        raise ApiError("Specialization not found.", 404)
    return jsonify({"specialization": payload})


@specializations_bp.route("/specializations", methods=["POST"])
@require_role("admin", "coordinator")
def api_specialization_create():
    """CREATE: {name, enrollment_id, session_type?, block_length?,
    periods_per_week?}. Defaults keep the documented minimal payload
    {name, enrollment_id} working: theory / 1 / 2."""
    from backend import specializations as spec_svc
    data = _data()
    name = (data.get("name") or "").strip() \
        if isinstance(data.get("name"), str) else ""
    if not name:
        raise ApiError("Missing required fields.", 422,
                       {"name": "This field is required."})
    enrollment_id = _required_int(data, "enrollment_id")
    session_type = (data.get("session_type") or "theory").strip() \
        if isinstance(data.get("session_type"), str) \
        else (data.get("session_type") or "theory")
    block_length = _optional_int(data, "block_length", default=1)
    periods_per_week = _optional_int(data, "periods_per_week", default=2)
    try:
        spec = spec_svc.create_specialization(
            db, name=name, enrollment_id=enrollment_id,
            session_type=session_type, block_length=block_length,
            periods_per_week=periods_per_week)
    except spec_svc.SpecializationError as exc:
        payload = exc.to_payload()
        raise ApiError(payload["error"], 422, None, code=payload["code"],
                       details=payload["details"],
                       failures=payload["failures"])
    return jsonify({"ok": True,
                    "message": f"Specialization '{spec.name}' added.",
                    "specialization": _spec_payload(spec.id)}), 201


@specializations_bp.route("/specializations/<int:sid>/delete", methods=["POST"])
@require_role("admin", "coordinator")
def api_specialization_delete(sid):
    from backend import specializations as spec_svc
    try:
        spec_svc.delete_specialization(db, sid)
    except spec_svc.SpecializationError as exc:
        payload = exc.to_payload()
        raise ApiError(payload["error"], 404
                       if "does not exist" in payload["error"] else 422,
                       code=payload["code"], details=payload["details"],
                       failures=payload["failures"])
    return jsonify({"ok": True, "message": "Specialization deleted."})


@specializations_bp.route("/specializations/<int:sid>/memberships", methods=["POST"])
@require_role("admin", "coordinator")
def api_specialization_membership_upsert(sid):
    """Add/update membership (upsert): {section_id, student_count}."""
    from backend import specializations as spec_svc
    data = _data()
    section_id = _required_int(data, "section_id")
    student_count = _required_int(data, "student_count")
    try:
        row = spec_svc.add_or_update_membership(
            db, sid, section_id, student_count)
    except spec_svc.SpecializationError as exc:
        payload = exc.to_payload()
        raise ApiError(payload["error"], 422, None, code=payload["code"],
                       details=payload["details"],
                       failures=payload["failures"])
    return jsonify({"ok": True,
                    "message": "Membership saved.",
                    "membership": {"id": row.id,
                                   "specialization_id": row.specialization_id,
                                   "section_id": row.section_id,
                                   "student_count": row.student_count},
                    "specialization": _spec_payload(sid)}), 201


@specializations_bp.route("/specializations/<int:sid>/memberships/delete",
              methods=["POST"])
@require_role("admin", "coordinator")
def api_specialization_membership_delete(sid):
    """POST-style delete: {section_id}."""
    from backend import specializations as spec_svc
    data = _data()
    section_id = _required_int(data, "section_id")
    try:
        spec_svc.delete_membership(db, sid, section_id)
    except spec_svc.SpecializationError as exc:
        payload = exc.to_payload()
        raise ApiError(payload["error"], 404
                       if "No membership" in payload["error"] else 422,
                       code=payload["code"], details=payload["details"],
                       failures=payload["failures"])
    return jsonify({"ok": True, "message": "Membership deleted.",
                    "specialization": _spec_payload(sid)})

