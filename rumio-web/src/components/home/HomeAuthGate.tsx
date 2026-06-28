"use client";

import { useEffect, useState } from "react";

import type { RouteListItem } from "@/lib/types";
import { tokenStore } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { AppHomePage } from "./AppHomePage";
import { LandingPage } from "./LandingPage";

interface Props {
  routes: RouteListItem[];
  totalRoutes: number;
}

export function HomeAuthGate({ routes, totalRoutes }: Props) {
  const { user, loading } = useAuth();

  // Optimistic guess so signed-in users don't sit on the marketing page for the
  // whole (slow) /me round-trip and then watch it flip to the app. We can't read
  // localStorage during SSR, so the first client render still matches the server
  // (LandingPage); the guess is applied right after mount, well before the
  // network call resolves. The route data is already on hand from the server.
  const [hasToken, setHasToken] = useState(false);
  useEffect(() => {
    setHasToken(Boolean(tokenStore.access));
  }, []);

  if (loading) {
    return hasToken ? (
      <AppHomePage routes={routes} />
    ) : (
      <LandingPage totalRoutes={totalRoutes} />
    );
  }
  if (user) return <AppHomePage routes={routes} />;
  return <LandingPage totalRoutes={totalRoutes} />;
}
