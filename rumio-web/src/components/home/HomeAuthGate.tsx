"use client";

import { useEffect, useState } from "react";

import type { RouteListItem } from "@/lib/types";
import { tokenStore } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { AppHomePage } from "./AppHomePage";

interface Props {
  routes: RouteListItem[];
  /** Public showcase home (server-rendered) for visitors who aren't signed in. */
  landing: React.ReactNode;
}

export function HomeAuthGate({ routes, landing }: Props) {
  const { user, loading } = useAuth();

  // Optimistic guess so signed-in users don't sit on the marketing page for the
  // whole (slow) /me round-trip and then watch it flip to the app. We can't read
  // localStorage during SSR, so the first client render still matches the server
  // (the showcase); the guess is applied right after mount, well before the
  // network call resolves. The route data is already on hand from the server.
  const [hasToken, setHasToken] = useState(false);
  useEffect(() => {
    setHasToken(tokenStore.hasSession());
  }, []);

  if (loading) {
    return hasToken ? <AppHomePage routes={routes} /> : <>{landing}</>;
  }
  if (user) return <AppHomePage routes={routes} />;
  return <>{landing}</>;
}
