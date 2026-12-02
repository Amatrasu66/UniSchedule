// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { clearApiCache, prefetchApi, STALE_TIME_MS, useApi } from "@/hooks/use-api.js";
import { emitInvalidation, resetInvalidationForTests } from "@/lib/invalidation.js";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

function Probe({ fetcher, domains, onApi }) {
  const api = useApi(fetcher, domains);
  onApi(api);
  return null;
}

function countingFetcher(calls, failFirst = false) {
  return () => {
    calls.push(1);
    if (failFirst && calls.length === 1) return Promise.reject(new Error("boom"));
    return Promise.resolve({ n: calls.length });
  };
}

describe("useApi invalidation subscription (Phase 6P.3)", () => {
  let container;
  let root;

  beforeEach(() => {
    clearApiCache();
    resetInvalidationForTests();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    vi.useRealTimers();
    await act(async () => {
      root.unmount();
    });
    container.remove();
  });

  async function renderProbe(props) {
    let api = null;
    await act(async () => {
      root.render(
        <Probe {...props} onApi={(next) => { api = next; }} />
      );
    });
    return () => api;
  }

  it("fetches on mount and refetches when a subscribed domain emits", async () => {
    const calls = [];
    const getApi = await renderProbe({ fetcher: countingFetcher(calls), domains: ["schedule"] });
    expect(calls.length).toBe(1);
    await act(async () => {
      emitInvalidation(["schedule"]);
    });
    expect(calls.length).toBe(2);
    expect(getApi().data).toEqual({ n: 2 });
    expect(getApi().isLoading).toBe(false);
  });

  it("ignores emissions for unrelated domains", async () => {
    const calls = [];
    await renderProbe({ fetcher: countingFetcher(calls), domains: ["preferences"] });
    expect(calls.length).toBe(1);
    await act(async () => {
      emitInvalidation(["schedule"]);
    });
    expect(calls.length).toBe(1);
  });

  it("refetches exactly once for a multi-domain emission matching twice", async () => {
    const calls = [];
    await renderProbe({ fetcher: countingFetcher(calls), domains: ["schedule", "overview"] });
    expect(calls.length).toBe(1);
    await act(async () => {
      emitInvalidation(["schedule", "overview"]);
    });
    expect(calls.length).toBe(2);
  });

  it("does not refetch after unmount and does not leak the subscription", async () => {
    const calls = [];
    await renderProbe({ fetcher: countingFetcher(calls), domains: ["schedule"] });
    expect(calls.length).toBe(1);
    await act(async () => {
      root.unmount();
    });
    await act(async () => {
      emitInvalidation(["schedule"]);
    });
    expect(calls.length).toBe(1);
  });

  it("does not create duplicate subscriptions across rerenders", async () => {
    const calls = [];
    const props = { fetcher: countingFetcher(calls), domains: ["schedule"] };
    let api = null;
    await act(async () => {
      root.render(<Probe {...props} onApi={(next) => { api = next; }} />);
    });
    await act(async () => {
      root.render(<Probe {...props} onApi={(next) => { api = next; }} />);
    });
    await act(async () => {
      root.render(<Probe {...props} onApi={(next) => { api = next; }} />);
    });
    expect(calls.length).toBe(1);
    expect(api).not.toBe(null);
    await act(async () => {
      emitInvalidation(["schedule"]);
    });
    expect(calls.length).toBe(2);
  });

  it("resubscribes when the domain set changes", async () => {
    const calls = [];
    const fetcher = countingFetcher(calls);
    let api = null;
    await act(async () => {
      root.render(<Probe fetcher={fetcher} domains={["schedule"]} onApi={(next) => { api = next; }} />);
    });
    expect(api).not.toBe(null);
    await act(async () => {
      root.render(<Probe fetcher={fetcher} domains={["overview"]} onApi={(next) => { api = next; }} />);
    });
    await act(async () => {
      emitInvalidation(["schedule"]);
    });
    expect(calls.length).toBe(1);
    await act(async () => {
      emitInvalidation(["overview"]);
    });
    expect(calls.length).toBe(2);
  });

  it("manual retry still works alongside the subscription", async () => {
    const calls = [];
    const getApi = await renderProbe({ fetcher: countingFetcher(calls), domains: ["schedule"] });
    await act(async () => {
      getApi().retry();
    });
    expect(calls.length).toBe(2);
    await act(async () => {
      emitInvalidation(["schedule"]);
    });
    expect(calls.length).toBe(3);
  });

  it("local retry and central emission in the same tick collapse to one GET", async () => {
    const calls = [];
    const getApi = await renderProbe({ fetcher: countingFetcher(calls), domains: ["schedule"] });
    expect(calls.length).toBe(1);
    await act(async () => {
      getApi().retry();
      emitInvalidation(["schedule"]);
    });
    expect(calls.length).toBe(2);
  });

  it("preserves loading and error behavior with subscriptions active", async () => {
    const calls = [];
    const getApi = await renderProbe({ fetcher: countingFetcher(calls, true), domains: ["schedule"] });
    expect(calls.length).toBe(1);
    expect(getApi().error?.message).toBe("boom");
    expect(getApi().isLoading).toBe(false);
    await act(async () => {
      getApi().retry();
    });
    expect(calls.length).toBe(2);
    expect(getApi().error).toBe(null);
    expect(getApi().data).toEqual({ n: 2 });
  });

  it("works with the object form { invalidateOn }", async () => {
    const calls = [];
    await renderProbe({ fetcher: countingFetcher(calls), domains: { invalidateOn: ["rooms"] } });
    await act(async () => {
      emitInvalidation(["rooms"]);
    });
    expect(calls.length).toBe(2);
  });

  it("works without domains exactly like before Phase 6P", async () => {
    const calls = [];
    const getApi = await renderProbe({ fetcher: countingFetcher(calls) });
    expect(calls.length).toBe(1);
    await act(async () => {
      emitInvalidation(["schedule"]);
    });
    expect(calls.length).toBe(1);
    await act(async () => {
      getApi().retry();
    });
    expect(calls.length).toBe(2);
  });
});

describe("useApi SWR cache & deduplication", () => {
  let container;
  let root;

  beforeEach(() => {
    clearApiCache();
    resetInvalidationForTests();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    vi.useRealTimers();
    await act(async () => {
      root.unmount();
    });
    container.remove();
  });

  it("serves fresh cached data on remount without duplicate fetch within staleTime", async () => {
    const calls = [];
    const fetcher = countingFetcher(calls);
    let api = null;

    await act(async () => {
      root.render(<Probe fetcher={fetcher} domains={["rooms"]} onApi={(v) => { api = v; }} />);
    });
    expect(calls.length).toBe(1);
    expect(api.data).toEqual({ n: 1 });
    expect(api.isLoading).toBe(false);

    // Unmount and remount within staleTime: should paint immediately with 0 extra fetches.
    await act(async () => {
      root.unmount();
    });
    root = createRoot(container);
    await act(async () => {
      root.render(<Probe fetcher={fetcher} domains={["rooms"]} onApi={(v) => { api = v; }} />);
    });
    expect(calls.length).toBe(1);
    expect(api.data).toEqual({ n: 1 });
    expect(api.isLoading).toBe(false);
  });

  it("revalidates stale cache in background without flashing isLoading: true", async () => {
    vi.useFakeTimers();
    const calls = [];
    const states = [];
    let resolveSecond;
    const fetcher = () => {
      calls.push(1);
      if (calls.length === 1) return Promise.resolve({ n: 1 });
      return new Promise((resolve) => {
        resolveSecond = resolve;
      });
    };

    await act(async () => {
      root.render(
        <Probe
          fetcher={fetcher}
          domains={["rooms"]}
          onApi={(v) => {
            states.push({ isLoading: v.isLoading, isRefreshing: v.isRefreshing, data: v.data });
          }}
        />
      );
    });
    expect(calls.length).toBe(1);

    await act(async () => {
      root.unmount();
    });
    vi.advanceTimersByTime(STALE_TIME_MS + 100);
    states.length = 0;

    root = createRoot(container);
    await act(async () => {
      root.render(
        <Probe
          fetcher={fetcher}
          domains={["rooms"]}
          onApi={(v) => {
            states.push({ isLoading: v.isLoading, isRefreshing: v.isRefreshing, data: v.data });
          }}
        />
      );
    });

    // Cached data is shown immediately with isLoading: false while refreshing in background
    expect(calls.length).toBe(2);
    expect(states.some((s) => s.isLoading)).toBe(false);
    expect(states[states.length - 1].data).toEqual({ n: 1 });
    expect(states[states.length - 1].isRefreshing).toBe(true);

    await act(async () => {
      resolveSecond({ n: 2 });
    });
    expect(states[states.length - 1].data).toEqual({ n: 2 });
    expect(states[states.length - 1].isRefreshing).toBe(false);
  });

  it("deduplicates concurrent in-flight fetches and marks unmounted cache stale on invalidation", async () => {
    const calls = [];
    let resolveFirst;
    const fetcher = () => {
      calls.push(1);
      if (calls.length === 1) {
        return new Promise((resolve) => {
          resolveFirst = resolve;
        });
      }
      return Promise.resolve({ n: calls.length });
    };

    const p1 = prefetchApi("/rooms", fetcher, ["rooms"]);
    const p2 = prefetchApi("/rooms", fetcher, ["rooms"]);
    expect(calls.length).toBe(1);
    resolveFirst({ n: 1 });
    await Promise.all([p1, p2]);

    // Emitting invalidation while unmounted marks cache stale so next mount refetches
    emitInvalidation(["rooms"]);
    let api = null;
    await act(async () => {
      root.render(<Probe fetcher={fetcher} domains={["rooms"]} onApi={(v) => { api = v; }} />);
    });
    expect(calls.length).toBe(2);
    expect(api.data).toEqual({ n: 2 });
  });
});
