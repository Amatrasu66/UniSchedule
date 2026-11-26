import { api } from "./client.js";

/**
 * @returns {Promise<{session_name: string, counts: Record<string, number>}>}
 */
export function getDashboard() {
  return api.get("/api/dashboard");
}
