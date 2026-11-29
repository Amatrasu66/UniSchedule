# UniSchedule — API Reference

All application endpoints are prefixed with `/api` and require a valid session cookie (except `/api/login` and the React static shell).

## Unified Error Contract

All JSON API endpoints enforce the **Phase 6Q Unified Error Contract** (`backend/errors.py`). API error responses follow a standardized shape:

```json
{
  "ok": false,
  "error": "Human-readable sanitized error message.",
  "code": "STABLE_MACHINE_READABLE_CODE",
  "details": { "optional": "context" },
  "field_errors": { "field_name": "Specific validation failure." },
  "failures": [
    { "code": "FAILURE_CODE", "message": "Failure detail.", "details": {} }
  ]
}
```

- **Sanitization Guarantee**: SQL fragments, database tracebacks, file paths, and environment secrets are never exposed to the client.
- **Standard Codes**: `AUTH_REQUIRED`, `INVALID_CREDENTIALS`, `NOT_FOUND`, `METHOD_NOT_ALLOWED`, `BAD_REQUEST`, `SCHEDULING_FAILED`, `SCHEDULING_INFEASIBLE`, `INTERNAL_ERROR`.

---

## Authentication & Session

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `POST` | `/api/login` | Sign in with username and password; sets session cookie. |
| `POST` | `/api/logout` | Terminate session and clear session cookie. |
| `GET` | `/api/me` | Return authenticated user details (`{id, username}`). |
| `POST` | `/api/change-password` | Update current administrator password. |

## Configuration & Infrastructure

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/dashboard` | Summary statistics (rooms, faculty, programs, enrollments, schedule status). |
| `GET` | `/api/config` | Read global configuration (working days, periods, break index, max consecutive teaching). |
| `POST` | `/api/config` | Update global scheduling configuration. |
| `GET` | `/api/rooms` | List all rooms (type, capacity, equipment count). |
| `POST` | `/api/rooms` | Create a new room with capacity and equipment. |
| `POST` | `/api/rooms/<id>/delete` | Delete a room. |

## Faculty & Availability

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/faculty` | List faculty with department, type, weekly max hours, and assigned workload. |
| `POST` | `/api/faculty` | Create a new faculty member. |
| `POST` | `/api/faculty/<id>/delete` | Delete a faculty member. |
| `GET` | `/api/faculty/<id>/availability` | Read faculty unavailable day/period slots. |
| `POST` | `/api/faculty/<id>/availability` | Update faculty unavailable day/period slots. |
| `GET` | `/api/faculty/<id>/preferences` | List faculty soft scheduling preferences (`TIME_WINDOW`, `DAY_OFF`). |
| `POST` | `/api/faculty/<id>/preferences` | Create a new soft scheduling preference. |
| `POST` | `/api/faculty/preferences/<pid>` | Update an existing preference weight or parameters. |
| `POST` | `/api/faculty/preferences/<pid>/delete`| Delete a soft preference. |

## Academic Structure & Enrollments

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/programs` | List academic degree programs. |
| `POST` | `/api/programs` | Create a degree program. |
| `POST` | `/api/programs/<id>/delete` | Delete a degree program. |
| `GET` | `/api/enrollments` | List enrollments (program + year + student counts + section counts). |
| `POST` | `/api/enrollments` | Create enrollment (automatically generates sections and lab groups). |
| `POST` | `/api/enrollments/<id>/delete` | Delete enrollment and associated sections. |
| `GET` | `/api/enrollments/<eid>/sections`| List sections for an enrollment with student counts and preferred room. |
| `POST` | `/api/sections/<sid>/preferred-room` | Set or clear section preferred theory room (`{room_id}`). |

## Specializations & Electives

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/specializations` | List all specializations with memberships, slots, and scheduled classes. |
| `GET` | `/api/specializations/<sid>` | Get detailed specification for a single specialization. |
| `POST` | `/api/specializations` | Create a specialization cohort under an enrollment. |
| `POST` | `/api/specializations/<sid>/delete` | Delete a specialization and its memberships/slots. |
| `POST` | `/api/specializations/<sid>/memberships` | Upsert section student count quota in a specialization. |
| `POST` | `/api/specializations/<sid>/memberships/delete` | Remove a section's membership from a specialization. |

## Subjects & Teaching Assignments

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/subjects` | List subjects with theory/practical hours, credits, and default block lengths. |
| `POST` | `/api/subjects` | Create a new subject. |
| `POST` | `/api/subjects/<id>/delete` | Delete a subject. |
| `GET` | `/api/assignments` | List teaching assignments with faculty, subject, section/group, and periods. |
| `POST` | `/api/assignments` | Create a teaching assignment. |
| `POST` | `/api/assignments/<id>/delete` | Delete a teaching assignment. |
| `POST` | `/api/assignments/<aid>/validate-reassign` | Dry-run check for faculty reassignment (`{faculty_id}`). |
| `POST` | `/api/assignments/<aid>/reassign` | Atomically reassign faculty member on an assignment. |
| `POST` | `/api/assignments/validate-swap` | Dry-run check for faculty swap (`{assignment_a_id, assignment_b_id}`). |
| `POST` | `/api/assignments/swap` | Atomically swap faculty between two assignments. |

## Schedule Generation & Interactive Editing

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `POST` | `/api/schedule/run` | Execute CP-SAT solver to generate conflict-free weekly timetable. |
| `GET` | `/api/schedule/classes` | List all scheduled classes with assignment context, room, lock, and slot status. |
| `POST` | `/api/schedule/classes/<cid>/validate-move` | Dry-run validation of class move (`{day, start_period, room_id}`). |
| `POST` | `/api/schedule/classes/<cid>/move` | Atomically move scheduled class to a new day, period, and room. |
| `GET` | `/api/locked-blocks` | List interdepartment locked blocks. |
| `POST` | `/api/locked-blocks` | Create and pin a new locked block. |
| `POST` | `/api/locked-blocks/<id>/delete` | Delete a locked block. |

## Timetable Views & Overview

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/overview` | Institutional breakdown of sections, groups, and faculty contact hours. |
| `GET` | `/api/timetable` | Timetable index with selectable section, faculty, and room lists. |
| `GET` | `/api/timetable/<view>/<id>` | Grid data for a specific view (`section`, `faculty`, `room`) with parallel lanes. |
| `GET` | `/api/timetable/free` | Who's Free matrix showing faculty availability hour-by-hour for a given day. |

## Bulk Ingestion & File Downloads

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `POST` | `/api/import/rooms` | Ingest rooms CSV file with transactional upsert. |
| `POST` | `/api/import/workload` | Ingest workload CSV file with auto-creation of entities. |
| `GET` | `/import/sample/<kind>` | Download sample CSV (`rooms` or `workload`). |
| `GET` | `/export/<view>/<id>/<fmt>` | Download timetable grid as `xlsx`, `csv`, or `html`. |
