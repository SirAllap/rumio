import type { Metadata } from "next";

import { HomeAuthGate } from "@/components/home/HomeAuthGate";
import { HomeShowcase } from "@/components/showcase/HomeShowcase";
import { homeJsonLd } from "@/components/showcase/seo";
import { listRoutes } from "@/lib/api";
import type { RouteListItem } from "@/lib/types";

import "./showcase.css";

export const dynamic = "force-dynamic";

const TITLE = "Rutas de senderismo en Andalucía con mapa, GPX y guía · Rumio";
const DESC =
  "Rutas de senderismo en Andalucía con distancia, desnivel, aparcamiento, agua y si se puede ir con perro. Elige tu ruta y síguela con la app sin cobertura.";

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESC,
  alternates: { canonical: "/" },
  openGraph: { type: "website", locale: "es_ES", siteName: "Rumio", title: TITLE, description: DESC, url: "/" },
  twitter: { card: "summary_large_image", title: TITLE, description: DESC },
};

export default async function HomePage() {
  let routes: RouteListItem[] = [];
  try {
    routes = (await listRoutes({ page: 1 })).results;
  } catch {
    routes = [];
  }

  return (
    <>
      <HomeAuthGate routes={routes} landing={<HomeShowcase />} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: homeJsonLd() }} />
    </>
  );
}
