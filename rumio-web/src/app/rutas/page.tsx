import type { Metadata } from "next";

import { listTitle, RouteList } from "@/components/showcase/RouteList";
import { parseQuery, type ListSearch } from "@/lib/showcase/query";

import "../showcase.css";

type Search = Promise<ListSearch>;

export async function generateMetadata(props: { searchParams: Search }): Promise<Metadata> {
  const query = parseQuery(await props.searchParams);
  const title = `${listTitle(query)} · Rumio`;
  const description =
    "Rutas de senderismo en Andalucía con distancia, desnivel, agua, permisos y si puedes ir con perro. Elige tu ruta y síguela con la app.";
  const filtered = query.q || query.near || (query.page ?? 1) > 1;
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: query.filter ? `/rutas?filtro=${query.filter}` : "/rutas" },
    robots: filtered ? { index: false, follow: true } : undefined,
    openGraph: { type: "website", locale: "es_ES", siteName: "Rumio", title, description },
  };
}

export default async function RoutesIndex(props: { searchParams: Search }) {
  return <RouteList query={parseQuery(await props.searchParams)} />;
}
