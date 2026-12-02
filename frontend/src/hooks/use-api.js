import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  subscribeAllInvalidations,
  subscribeInvalidation,
} from "@/lib/invalidation.js";

export const STALE_TIME_MS = 45_000;
export const GC_TIME_MS = 300_000;

const apiCache = new Map();
const inFlight = new Map();
const fetcherIds = new WeakMap();
let nextFetcherId = 1;

function getFetcherKey(fetcher) {
  let id = fetcherIds.get(fetcher);
  if (!id) {
    id = `fn:${nextFetcherId++}`;
    fetcherIds.set(fetcher, id);
  }
  return id;
}

function resolveDomains(arg) {
  if (!arg) return [];
  const raw = Array.isArray(arg) ? arg : arg.invalidateOn;
  if (!Array.isArray(raw)) return [];
  return raw.filter((domain) => typeof domain === "string" && domain !== "");
}

function resolveCacheKey(fetcher, arg) {
  if (
    arg &&
    !Array.isArray(arg) &&
    typeof arg.cacheKey === "string" &&
    arg.cacheKey !== ""
  ) {
    return arg.cacheKey;
  }
  return getFetcherKey(fetcher);
}

function readCacheEntry(cacheKey) {
  const entry = apiCache.get(cacheKey);
  if (!entry) return null;
  if (Date.now() - entry.updatedAt > GC_TIME_MS && !entry.stale) {
    apiCache.delete(cacheKey);
    return null;
  }
  return entry;
}

function isEntryFresh(entry) {
  if (!entry || entry.stale) return false;
  return Date.now() - entry.updatedAt < STALE_TIME_MS;
}

// Mark matching cached entries stale whenever a mutation emits invalidations,
// even if the consuming page is currently unmounted.
subscribeAllInvalidations((emittedDomains) => {
  for (const entry of apiCache.values()) {
    if (!entry.domains || entry.domains.size === 0) continue;
    for (const domain of emittedDomains) {
      if (entry.domains.has(domain)) {
        entry.stale = true;
        break;
      }
    }
  }
});

function executeFetch(cacheKey, fetcher, { force = false, domains = [] } = {}) {
  const existing = readCacheEntry(cacheKey);
  if (existing && domains.length > 0) {
    for (const d of domains) existing.domains.add(d);
  }

  if (!force && isEntryFresh(existing)) {
    return Promise.resolve(existing.data);
  }

  if (!force && inFlight.has(cacheKey)) {
    return inFlight.get(cacheKey);
  }

  const domainSet = new Set(existing?.domains || []);
  for (const d of domains) domainSet.add(d);

  const promise = Promise.resolve(fetcher()).then(
    (result) => {
      if (inFlight.get(cacheKey) === promise) {
        inFlight.delete(cacheKey);
      }
      apiCache.set(cacheKey, {
        data: result,
        updatedAt: Date.now(),
        stale: false,
        domains: domainSet,
      });
      return result;
    },
    (err) => {
      if (inFlight.get(cacheKey) === promise) {
        inFlight.delete(cacheKey);
      }
      throw err;
    }
  );

  inFlight.set(cacheKey, promise);
  return promise;
}

/**
 * Prefetch a resource into the SWR cache if missing or stale.
 * Safe to call on hover/focus; deduplicates in-flight requests and swallows errors.
 */
export function prefetchApi(key, fetcher, domains = []) {
  if (typeof fetcher !== "function") return Promise.resolve();
  const cacheKey = getFetcherKey(fetcher);
  const existing = readCacheEntry(cacheKey);
  if (isEntryFresh(existing) || inFlight.has(cacheKey)) {
    return inFlight.get(cacheKey) || Promise.resolve(existing?.data);
  }
  const normalizedDomains = resolveDomains(domains);
  return executeFetch(cacheKey, fetcher, {
    force: false,
    domains: normalizedDomains,
  }).catch(() => {});
}

/**
 * Clear all cached API responses and in-flight entries (used in tests and logout).
 */
export function clearApiCache() {
  apiCache.clear();
  inFlight.clear();
}

/**
 * Shared SWR-enabled GET hook for read-only API pages.
 * Returns { data, error, isLoading, isRefreshing, retry }.
 */
export function useApi(fetcher, invalidateOn) {
  const cacheKey = useMemo(
    () => resolveCacheKey(fetcher, invalidateOn),
    [fetcher, invalidateOn]
  );

  const domainsKey = useMemo(() => {
    const unique = [...new Set(resolveDomains(invalidateOn))].sort();
    return unique.join("\0");
  }, [invalidateOn]);

  const initialEntry = readCacheEntry(cacheKey);
  const [state, setState] = useState(() => ({
    data: initialEntry ? initialEntry.data : null,
    error: null,
    isLoading: !initialEntry,
    isRefreshing: Boolean(initialEntry && !isEntryFresh(initialEntry)),
  }));
  const [attempt, setAttempt] = useState(0);
  const forceNextRef = useRef(false);

  const triggerFetch = useCallback((force = false) => {
    if (force) {
      forceNextRef.current = true;
    }
    setState((prev) => ({
      ...prev,
      error: null,
      isLoading: prev.data === null,
      isRefreshing: prev.data !== null,
    }));
    setAttempt((n) => n + 1);
  }, []);

  const retry = useCallback(() => {
    triggerFetch(true);
  }, [triggerFetch]);

  useEffect(() => {
    let cancelled = false;
    const force = forceNextRef.current;
    forceNextRef.current = false;

    const domains = domainsKey === "" ? [] : domainsKey.split("\0");
    const cached = readCacheEntry(cacheKey);
    if (cached && domains.length > 0) {
      for (const d of domains) cached.domains.add(d);
    }

    if (!force && isEntryFresh(cached)) {
      return () => {
        cancelled = true;
      };
    }

    executeFetch(cacheKey, fetcher, { force, domains }).then(
      (result) => {
        if (cancelled) return;
        setState({
          data: result,
          error: null,
          isLoading: false,
          isRefreshing: false,
        });
      },
      (err) => {
        if (cancelled) return;
        setState((prev) => ({
          ...prev,
          error: err,
          isLoading: false,
          isRefreshing: false,
        }));
      }
    );

    return () => {
      cancelled = true;
    };
  }, [attempt, cacheKey, domainsKey, fetcher]);

  useEffect(() => {
    if (domainsKey === "") return undefined;
    const domains = domainsKey.split("\0");
    return subscribeInvalidation(domains, () => {
      triggerFetch(true);
    });
  }, [domainsKey, triggerFetch]);

  const cached = readCacheEntry(cacheKey);
  const data = cached ? cached.data : state.data;
  const isLoading = cached ? false : state.isLoading;
  const isRefreshing = state.isRefreshing || Boolean(cached && !isEntryFresh(cached));

  return {
    data,
    error: state.error,
    isLoading,
    isRefreshing,
    retry,
  };
}
