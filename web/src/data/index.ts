import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { demoRepo } from './demoRepo.ts';
import { supabaseRepo } from './supabaseRepo.ts';
import type { Repo } from './types.ts';
import { WRITE_METHODS } from './types.ts';

export const isDemo = (import.meta.env.VITE_DATA ?? 'demo') === 'demo';

// Every write bumps a version; useLoad re-runs its loader, so open screens show the new numbers.
let version = 0;
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => (listeners.add(fn), () => listeners.delete(fn));
export function invalidate() {
  version += 1;
  listeners.forEach((fn) => fn());
}

function withRefresh(source: Repo): Repo {
  const wrapped = { ...source };
  for (const name of WRITE_METHODS) {
    const fn = source[name] as (...args: unknown[]) => Promise<unknown>;
    (wrapped as Record<string, unknown>)[name] = async (...args: unknown[]) => {
      try {
        return await fn(...args);
      } finally {
        invalidate();
      }
    };
  }
  return wrapped;
}

export const repo: Repo = withRefresh(isDemo ? demoRepo : supabaseRepo);

/** Minimal async loader: re-runs when deps change or after any write. Keeps the last data while reloading. */
export function useLoad<T>(load: () => Promise<T>, deps: unknown[]) {
  const v = useSyncExternalStore(subscribe, () => version);
  const [state, setState] = useState<{ data?: T; error?: Error; loading: boolean }>({ loading: true });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    setState((s) => ({ ...s, loading: true }));
    load().then(
      (data) => live && setState({ data, loading: false }),
      (error: Error) => live && setState({ error, loading: false }),
    );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, v, attempt]);
  const retry = useCallback(() => setAttempt((a) => a + 1), []);
  return { ...state, retry };
}

/** Wraps a write for a button: pending flag + error message, no double submits. */
export function useAction<A extends unknown[], R>(fn: (...args: A) => Promise<R>) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = useCallback(
    async (...args: A): Promise<R | undefined> => {
      if (pending) return undefined;
      setPending(true);
      setError(null);
      try {
        return await fn(...args);
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
        return undefined;
      } finally {
        setPending(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [fn, pending],
  );
  return { run, pending, error, clearError: () => setError(null) };
}
