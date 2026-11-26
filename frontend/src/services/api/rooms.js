import { api } from "./client.js";

/**
 * @typedef {Object} Room
 * @property {number} id
 * @property {string} name
 * @property {"theory"|"lab"} room_type
 * @property {number} capacity
 * @property {number|null} equipment_count
 */

/** @returns {Promise<Room[]>} */
export function getRooms() {
  return api.get("/api/rooms").then((payload) => payload.rooms ?? []);
}

/**
 * @param {{name: string, room_type: "theory"|"lab", capacity: number, equipment_count?: number|null}} payload
 * @returns {Promise<{ok: boolean, message: string, room: Room}>}
 */
export function createRoom(payload) {
  return api.post("/api/rooms", payload);
}

/**
 * @param {number} id
 * @returns {Promise<{ok: boolean, message: string}>}
 */
export function deleteRoom(id) {
  return api.post(`/api/rooms/${id}/delete`);
}
