// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ToastProvider } from "@/components/feedback/toast.jsx";
import { AssignmentsPage } from "@/pages/Assignments/AssignmentsPage.jsx";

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

const ASSIGNMENTS_PAYLOAD = {
  assignments: [
    {
      id: 1,
      faculty_id: 1,
      faculty_name: "Dr. Sharma",
      subject_id: 1,
      subject_name: "Algorithms",
      session_type: "theory",
      section_id: 1,
      lab_group_id: null,
      group: "BCA-1-A",
      periods_per_week: 3,
      block_length: 1,
      version: 1,
    },
  ],
  faculty: [
    { id: 1, name: "Dr. Sharma" },
    { id: 2, name: "Prof. Rao" },
  ],
  subjects: [{ id: 1, name: "Algorithms", code: "BCA201", theory_hours_per_week: 3 }],
  sections: [{ id: 1, name: "BCA-1-A" }],
  lab_groups: [],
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

describe("AssignmentsPage interactions", () => {
  it("renders teaching assignments and opens Add Assignment dialog", async () => {
    vi.stubGlobal("fetch", async (url) => {
      if (url === "/api/assignments") return jsonResponse(ASSIGNMENTS_PAYLOAD);
      return jsonResponse({}, 404);
    });

    await act(async () => {
      root.render(
        <MemoryRouter>
          <ToastProvider>
            <AssignmentsPage />
          </ToastProvider>
        </MemoryRouter>
      );
    });
    await flush();
    await flush();

    expect(container.textContent).toContain("Algorithms");
    expect(container.textContent).toContain("Dr. Sharma");

    const addBtn = Array.from(container.querySelectorAll("button")).find((b) =>
      b.textContent.includes("Add Assignment")
    );
    expect(addBtn).toBeTruthy();

    await act(async () => {
      addBtn.click();
    });
    await flush();

    expect(document.body.textContent).toContain("Add assignment");
  }, 15000);
});
