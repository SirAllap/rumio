import { HomeAuthGate } from "@/components/home/HomeAuthGate";
import { listRoutes } from "@/lib/api";
import type { RouteListItem } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  let routes: RouteListItem[] = [];
  let totalRoutes = 0;
  try {
    const data = await listRoutes({ page: 1 });
    routes = data.results;
    totalRoutes = data.count;
  } catch {
    routes = [];
    totalRoutes = 0;
  }

  return <HomeAuthGate routes={routes} totalRoutes={totalRoutes} />;
}
