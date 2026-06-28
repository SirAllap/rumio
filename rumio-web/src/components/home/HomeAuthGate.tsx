"use client";

import type { RouteListItem } from "@/lib/types";
import { useAuth } from "@/lib/auth";
import { AppHomePage } from "./AppHomePage";
import { LandingPage } from "./LandingPage";

interface Props {
  routes: RouteListItem[];
  totalRoutes: number;
}

export function HomeAuthGate({ routes, totalRoutes }: Props) {
  const { user, loading } = useAuth();

  if (loading) return <LandingPage totalRoutes={totalRoutes} />;
  if (user) return <AppHomePage routes={routes} />;
  return <LandingPage totalRoutes={totalRoutes} />;
}
