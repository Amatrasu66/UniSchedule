import { api } from "./client.js";

/**
 * Interactive timetable editor reads + manual-move clients (Phase 6O).
 *
 * The backend stays the sole authority for whether a move is valid: these
 * functions only transport its payloads — including the structured
 * `{ error, code, details, failures }` envelope on 422/404s, preserved
 * verbatim on ApiError.payload for FailureList rendering.
 *
 * None of these endpoints regenerates the timetable or invokes the
 * CP-SAT scheduler; moves relocate exactly one ScheduledClass.
 */

/**
 * @typedef {Object} ScheduledClass
 * @property {number} id
 * @property {number} assignment_id
 * @property {string} day
 * @property {number} start_period
 * @property {number} length
 * @property {number} room_id
 * @property {string} room
 * @property {string} subject
 * @property {string} faculty
 * @property {boolean} is_locked
 * @property {number} [version]
 * @property {string|null} [updated_by]
 */

/** @returns {Promise<{classes: ScheduledClass[], days: string[], periods: string[], break_after: number|null, has_schedule: boolean}>} */
export function getScheduledClasses() {
  return api.get("/api/schedule/classes");
}

/**
 * @param {number} id
 * @param {{day: string, start_period: number, room_id: number}} payload
 * @returns {Promise<{ok: boolean, noop: boolean, message: string, candidate: Object, current: Object}>}
 */
export function validateMove(id, { day, start_period, room_id }) {
  return api.post(`/api/schedule/classes/${id}/validate-move`, {
    day,
    start_period,
    room_id,
  });
}

/**
 * @param {number} id
 * @param {{day: string, start_period: number, room_id: number, version?: number}} payload
 * @returns {Promise<{ok: boolean, noop: boolean, message: string, scheduled_class: ScheduledClass}>}
 */
export function moveScheduledClass(id, { day, start_period, room_id, version }) {
  const body = {
    day,
    start_period,
    room_id,
    ...(version !== undefined ? { version } : {}),
  };
  return api.post(`/api/schedule/classes/${id}/move`, body);
}
