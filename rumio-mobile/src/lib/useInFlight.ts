import { useCallback, useRef, useState } from "react";

/**
 * One-at-a-time guard for buttons that call the server. `run(key, fn)` ignores
 * new calls while one is in flight (a second tap on a slow server does
 * nothing instead of sending a duplicate), and `busy` names the running key
 * so the pressed button can show a spinner and the rest can lock.
 */
export function useInFlight() {
  const running = useRef(false);
  const [busy, setBusy] = useState<string | null>(null);
  const run = useCallback(async <T,>(key: string, fn: () => Promise<T>): Promise<T | undefined> => {
    if (running.current) return undefined;
    running.current = true;
    setBusy(key);
    try {
      return await fn();
    } finally {
      running.current = false;
      setBusy(null);
    }
  }, []);
  return { busy, run };
}
