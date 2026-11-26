// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ToastProvider } from "@/components/feedback/toast.jsx";
import { TimetableEditorPage } from "@/pages/Timetable/TimetableEditorPage.jsx";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

function jsonResponse(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name) => (String(name).toLowerCase() === "content-type" ? "application/json" : "") },
    json: async () => body,
    text: async () => JSON.stringify(body),
  };
}

const CLASSES_PAYLOAD = {
  has_schedule: true,
  days: ["Mon", "Tue"],
  periods: ["09:00-10:00", "10:00-11:00"],
  break_after: null,
  classes: [
    {
      id: 1,
      assignment_id: 10,
      day: "Mon",
      start_period: 0,
      length: 1,
      room_id: 1,
      room: "101",
      subject: "Programming in C",
      subject_id: 1,
      faculty: "Dr. Sharma",
      faculty_id: 1,
      session_type: "theory",
      section_id: 1,
      section: "BCA-1-A",
      lab_group_id: null,
      lab_group: null,
      specialization_id: null,
      specialization: null,
      run_id: "r1",
      is_locked: false,
      slot_id: null,
      locked_block_id: null,
      version: 3,
    },
  ],
};

const ROOMS_PAYLOAD = {
  rooms: [
    { id: 1, name: "101", room_type: "theory", capacity: 80, equipment_count: null },
    { id: 2, name: "102", room_type: "theory", capacity: 80, equipment_count: null },
  ],
};

let container;
let root;

beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => {
    root.unmount();
  });
  container.remove();
  vi.unstubAllGlobals();
});

async function flush() {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
}

describe("TimetableEditorPage interactions", () => {
  it("renders scheduled classes, validates a move, and sends version on apply", async () => {
    const calls = [];
    vi.stubGlobal("fetch", async (url, init = {}) => {
      calls.push({ url, method: init.method ?? "GET", body: init.body });
      if (url === "/api/schedule/classes") return jsonResponse(CLASSES_PAYLOAD);
      if (url === "/api/rooms") return jsonResponse(ROOMS_PAYLOAD);
      if (url === "/api/schedule/classes/1/validate-move") {
        return jsonResponse({ ok: true, noop: false, message: "Move is valid.", candidate: { day: "Mon", start_period: 0, room_id: 1 }, current: {} });
      }
      if (url === "/api/schedule/classes/1/move") {
        return jsonResponse({ ok: true, noop: false, message: "Moved.", scheduled_class: CLASSES_PAYLOAD.classes[0] });
      }
      return jsonResponse({}, 404);
    });

    await act(async () => {
      root.render(
        <MemoryRouter>
          <ToastProvider>
            <TimetableEditorPage />
          </ToastProvider>
        </MemoryRouter>
      );
    });
    await flush();
    await flush();

    expect(container.textContent).toContain("Programming in C");
    const classBtn = Array.from(container.querySelectorAll("button")).find((b) =>
      b.textContent.includes("Programming in C")
    );
    expect(classBtn).toBeTruthy();

    await act(async () => {
      classBtn.click();
    });
    await flush();

    const validateBtn = Array.from(document.body.querySelectorAll("button")).find((b) =>
      b.textContent.includes("Validate Move")
    );
    expect(validateBtn).toBeTruthy();

    await act(async () => {
      validateBtn.click();
    });
    await flush();

    const applyBtn = Array.from(document.body.querySelectorAll("button")).find((b) =>
      b.textContent.includes("Apply Move")
    );
    expect(applyBtn).toBeTruthy();

    await act(async () => {
      applyBtn.click();
    });
    await flush();

    const moveCall = calls.find((c) => c.url === "/api/schedule/classes/1/move");
    expect(moveCall).toBeTruthy();
    expect(JSON.parse(moveCall.body)).toMatchObject({ version: 3 });
  }, 15000);

  it("shows stale schedule refresh prompt on 409 Conflict", async () => {
    vi.stubGlobal("fetch", async (url) => {
      if (url === "/api/schedule/classes") return jsonResponse(CLASSES_PAYLOAD);
      if (url === "/api/rooms") return jsonResponse(ROOMS_PAYLOAD);
      if (url === "/api/schedule/classes/1/validate-move") {
        return jsonResponse({ ok: true, noop: false, message: "Valid.", candidate: { day: "Mon", start_period: 0, room_id: 1 }, current: {} });
      }
      if (url === "/api/schedule/classes/1/move") {
        return jsonResponse({ ok: false, code: "STALE_VERSION", error: "Modified by another user." }, 409);
      }
      return jsonResponse({}, 404);
    });

    await act(async () => {
      root.render(
        <MemoryRouter>
          <ToastProvider>
            <TimetableEditorPage />
          </ToastProvider>
        </MemoryRouter>
      );
    });
    await flush();
    await flush();

    const classBtn = Array.from(container.querySelectorAll("button")).find((b) =>
      b.textContent.includes("Programming in C")
    );
    await act(async () => {
      classBtn.click();
    });
    await flush();

    const validateBtn = Array.from(document.body.querySelectorAll("button")).find((b) =>
      b.textContent.includes("Validate Move")
    );
    await act(async () => {
      validateBtn.click();
    });
    await flush();

    const applyBtn = Array.from(document.body.querySelectorAll("button")).find((b) =>
      b.textContent.includes("Apply Move")
    );
    await act(async () => {
      applyBtn.click();
    });
    await flush();

    expect(document.body.textContent).toContain("Schedule out of date");
    expect(document.body.textContent).toContain("Refresh schedule");
  }, 15000);
});
