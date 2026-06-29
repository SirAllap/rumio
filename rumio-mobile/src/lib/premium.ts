import { useEffect, useState } from "react";

import { useAuth } from "./auth";

/**
 * Premium entitlement. The real source of truth is `user.is_premium` (set
 * server-side and returned by /me). In development we also allow a local
 * override so gated UI can be previewed without a premium account — this is
 * gated on `__DEV__` and never affects release builds or the server, which
 * enforces premium independently (see core.permissions.IsPremium).
 */

let devOverride = false;
const listeners = new Set<() => void>();

export function setDevPremium(on: boolean) {
  devOverride = on;
  listeners.forEach((l) => l());
}

export function getDevPremium(): boolean {
  return devOverride;
}

export function usePremium(): boolean {
  const { user } = useAuth();
  const [override, setOverride] = useState(devOverride);
  useEffect(() => {
    const listener = () => setOverride(devOverride);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);
  return Boolean(user?.is_premium) || (__DEV__ && override);
}
