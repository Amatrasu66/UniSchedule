import { api } from "./client.js";

/**
 * @typedef {Object} UserProfile
 * @property {string|null} [id]
 * @property {string} [email]
 * @property {string} [username]
 * @property {string} [full_name]
 * @property {"admin"|"coordinator"|"viewer"} [role]
 * @property {boolean} [is_active]
 */

/**
 * @param {string} username
 * @param {string} password
 * @param {string} [next]
 * @returns {Promise<{ok: boolean, username: string, redirect?: string}>}
 */
export function login(username, password, next) {
  const suffix = next ? `?next=${encodeURIComponent(next)}` : "";
  return api.post(`/api/login${suffix}`, { username, password });
}

/** @returns {Promise<{ok: boolean, message: string}>} */
export function logout() {
  return api.post("/api/logout");
}

/** @returns {Promise<UserProfile>} */
export function me() {
  return api.get("/api/me");
}

/**
 * @param {{currentPassword: string, newPassword: string, confirmPassword: string}} params
 * @returns {Promise<{ok: boolean, message: string}>}
 */
export function changePassword({ currentPassword, newPassword, confirmPassword }) {
  return api.post("/api/change-password", {
    current_password: currentPassword,
    new_password: newPassword,
    confirm_password: confirmPassword,
  });
}
