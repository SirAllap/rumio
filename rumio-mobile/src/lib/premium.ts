import { useEffect, useState } from "react";

import { useAuth } from "./auth";

/**
 * Premium entitlement. The real source of truth is `user.is_premium` (set
 * server-side and returned by /me). In development we also allow a local
 * override so gated UI can be previewed without a premium account — this is
 * gated on `__DEV__` and never affects release builds or the server, which
 * enforces premium independently (see core.permissions.IsPremium).
 */

/**
 * While true, every Premium-gated *feature* (following a route, offline
 * downloads, live sharing, premium filters) is open to all signed-in users.
 * Flip to false to bring the paywall back. The server has the matching switch
 * (PREMIUM_FREE_FOR_ALL) because it enforces the gates independently.
 */
export const ALL_FEATURES_FREE = true;

/** Staff, superusers and moderators: they never need (or see) a Premium upsell. */
export function isAdminUser(user: { is_superuser?: boolean; can_moderate?: boolean } | null | undefined): boolean {
  return Boolean(user?.is_superuser || user?.can_moderate);
}

let devOverride = false;
const listeners = new Set<() => void>();

export function setDevPremium(on: boolean) {
  devOverride = on;
  listeners.forEach((l) => l());
}

export function getDevPremium(): boolean {
  return devOverride;
}

/**
 * True when the user actually holds Premium (not the free-for-all grant). Used
 * for ad-free: ads keep showing while features are free, since nobody has paid.
 */
export function useAdFree(): boolean {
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
  return ALL_FEATURES_FREE || isAdminUser(user) || Boolean(user?.is_premium) || (__DEV__ && override);
}

/**
 * Whether to show "get Premium" prompts. Never while everything is free, and
 * never to admins or people who already have it.
 */
export function useShowUpsell(): boolean {
  const { user } = useAuth();
  if (ALL_FEATURES_FREE) return false;
  return !user?.is_premium && !isAdminUser(user);
}
