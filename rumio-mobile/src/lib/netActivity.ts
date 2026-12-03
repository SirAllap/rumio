import { useSyncExternalStore } from "react";

/**
 * Tracks requests to our API that are taking long — on the free server a
 * cold start makes the first requests wait up to a minute. While any request
 * has been pending longer than SLOW_AFTER_MS, `useServerSlow()` is true and
 * the app shows a global "waking up the server…" bar, so nobody wonders
 * whether their tap did anything (and taps again). Dependency-free.
 */
export const SLOW_AFTER_MS = 2500;

let slowCount = 0;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((l) => l());
}

/** Call when a request starts; call the returned function when it settles. */
export function trackRequest(): () => void {
  let slow = false;
  const timer = setTimeout(() => {
    slow = true;
    slowCount++;
    emit();
  }, SLOW_AFTER_MS);
  return () => {
    clearTimeout(timer);
    if (slow) {
      slowCount = Math.max(0, slowCount - 1);
      emit();
    }
  };
}

export function isServerSlow(): boolean {
  return slowCount > 0;
}

function subscribe(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export function useServerSlow(): boolean {
  return useSyncExternalStore(subscribe, isServerSlow, isServerSlow);
}
