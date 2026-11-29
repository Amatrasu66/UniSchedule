import { api } from "./client.js";

/**
 * @typedef {Object} Program
 * @property {number} id
 * @property {string} name
 * @property {string|null} department
 */

/** @returns {Promise<Program[]>} */
export function getPrograms() {
  return api.get("/api/programs").then((payload) => payload.programs ?? []);
}

/**
 * @param {{name: string, department?: string}} payload
 * @returns {Promise<{ok: boolean, message: string, program: Program}>}
 */
export function createProgram(payload) {
  return api.post("/api/programs", payload);
}

/**
 * @param {number} id
 * @returns {Promise<{ok: boolean, message: string}>}
 */
export function deleteProgram(id) {
  return api.post(`/api/programs/${id}/delete`);
}
