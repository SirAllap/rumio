import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { listTitle, RouteList } from "@/components/showcase/RouteList";
import { PROVINCE_BY_KEY, PROVINCES } from "@/lib/showcase/editorial";

import { parseQuery, type ListSearch } from "@/lib/showcase/query";
import "../../showcase.css";

type Params = Promise<{ provincia: string }>;
type Search = Promise<ListSearch>;

export function generateStaticParams() {
  return PROVINCES.map((p) => ({ provincia: p.key }));
}

export async function generateMetadata(props: { params: Params; searchParams: Search }): Promise<Metadata> {
  const { provincia } = await props.params;
  const prov = PROVINCE_BY_KEY[provincia];
  if (!prov) return { title: "Provincia no encontrada" };
  const query = parseQuery(await props.searchParams, provincia);
  const title = `${listTitle(query).replace("Las mejores rutas", "Rutas")}: mapa, GPX y si puedes ir con perro · Rumio`;
  const description = `Rutas de senderismo en ${prov.name}: distancia, desnivel, agua, permisos y si puedes ir con perro. Elige tu ruta y síguela con la app sin cobertura.`;
  const base = `/rutas/${provincia}`;
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: query.filter ? `${base}?filtro=${query.filter}` : base },
    robots: query.q || query.near || (query.page ?? 1) > 1 ? { index: false, follow: true } : undefined,
    openGraph: { type: "website", locale: "es_ES", siteName: "Rumio", title, description, url: base },
  };
}

export default async function ProvincePage(props: { params: Params; searchParams: Search }) {
  const { provincia } = await props.params;
  if (!PROVINCE_BY_KEY[provincia]) notFound();
  return <RouteList query={parseQuery(await props.searchParams, provincia)} />;
}
