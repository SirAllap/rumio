import type { MetadataRoute } from "next";

import { listRoutes } from "@/lib/api";
import { PROVINCES } from "@/lib/showcase/editorial";

export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";

  let routeEntries: MetadataRoute.Sitemap = [];
  try {
    const { results } = await listRoutes({});
    routeEntries = results.map((r) => ({
      url: `${base}/routes/${r.id}`,
      lastModified: r.created_at,
    }));
  } catch {
    /* API unavailable at build time — ship the static pages only */
  }

  const staticPages = [
    "",
    "/rutas",
    ...PROVINCES.map((p) => `/rutas/${p.key}`),
    "/app",
    "/explore",
    "/challenges",
    "/heatmap",
  ].map((p) => ({
    url: `${base}${p}`,
  }));

  return [...staticPages, ...routeEntries];
}
