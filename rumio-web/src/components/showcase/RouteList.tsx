import Link from "next/link";
import { ChevronDown, ChevronRight, Clock, Dog, Download, Droplets, Mail, MapPin, Route as RouteIcon } from "lucide-react";

import { featuredRoutes, FILTERS, listShowcase, provinceCounts, routeDetail, type ListQuery } from "@/lib/showcase/data";
import { GENERIC_FAQ, PROVINCE_BY_KEY, PROVINCE_ROUTE_PHOTO } from "@/lib/showcase/editorial";
import { coverPhoto, loadCards } from "@/lib/showcase/load";
import { LEGEND } from "@/lib/showcase/model";
import { placePhoto } from "@/lib/showcase/photos";

import { RouteRow } from "./cards";
import { Credit, Header, Pic, SITE, Showcase } from "./chrome";
import { SendToPhone } from "./client";
import { ProvinceTiles, provincePhotos } from "./HomeShowcase";
import { breadcrumbs, faqPage, ld } from "./seo";
import ShowcaseMap from "./ShowcaseMap";

const FILTER_ICON: Partial<Record<string, typeof Dog>> = {
  "con-perro": Dog,
  "con-agua": Droplets,
  circulares: RouteIcon,
  cortas: Clock,
};

export function listTitle(q: ListQuery): string {
  const where = q.province ? PROVINCE_BY_KEY[q.province]?.name ?? q.province : "Andalucía";
  if (q.q) return `Rutas para «${q.q}»`;
  if (q.near) return "Rutas de senderismo cerca de ti";
  if (q.filter && FILTERS[q.filter]) return `Rutas ${FILTERS[q.filter].label.toLowerCase()} en ${where}`;
  return `Las mejores rutas de senderismo en ${where}`;
}

export async function RouteList({ query }: { query: ListQuery }) {
  const base = query.province ? `/rutas/${query.province}` : "/rutas";
  const prov = query.province ? PROVINCE_BY_KEY[query.province] : undefined;
  const where = prov?.name ?? "Andalucía";
  const page = query.page ?? 1;
  const plain = !query.q && !query.near && !query.filter;

  const [data, featured, counts, provPhotos] = await Promise.all([
    listShowcase(query),
    plain && page === 1 ? featuredRoutes() : Promise.resolve([]),
    provinceCounts(),
    provincePhotos(),
  ]);
  const total = data?.count ?? 0;
  const top = featured.filter((r) => !query.province || r.province === query.province);
  const topIds = new Set(top.map((r) => r.id));
  const routes = [...top, ...(data?.results ?? []).filter((r) => !topIds.has(r.id))];
  const cards = await loadCards(routes, { width: 480 });

  const heroRoute = query.province ? PROVINCE_ROUTE_PHOTO[query.province] : 65;
  const hero = heroRoute
    ? await coverPhoto(await routeDetail(heroRoute), 1600)
    : prov
      ? await placePhoto(prov.photo.place, prov.photo.caption, prov.photo.index, 1600)
      : null;

  const faq: [string, string][] = [...(prov?.faq ?? []), ...GENERIC_FAQ];
  const pages = Math.max(1, Math.ceil(total / 20));
  const qs = (extra: Record<string, string | number | undefined>) => {
    const p = new URLSearchParams();
    if (query.q) p.set("q", query.q);
    if (query.near) p.set("cerca", `${query.near[0]},${query.near[1]}`);
    for (const [k, v] of Object.entries(extra)) if (v !== undefined && v !== "") p.set(k, String(v));
    const s = p.toString();
    return s ? `?${s}` : "";
  };
  const crumbs: [string, string][] = [
    ["Inicio", "/"],
    ["Andalucía", "/rutas"],
    ...(prov ? ([[prov.name, base]] as [string, string][]) : []),
  ];

  return (
    <Showcase header={<Header active="rutas" />}>
      <section className="phero">
        <Pic photo={hero} alt={hero?.caption ?? ""} />
        <div className="wrap">
          <nav className="crumb" aria-label="Migas de pan">
            {crumbs.map(([n, u], i) =>
              i < crumbs.length - 1 ? (
                <span key={u} style={{ display: "contents" }}>
                  <Link href={u}>{n}</Link>
                  <ChevronRight className="i s" aria-hidden />
                </span>
              ) : (
                <b key={u}>{n}</b>
              ),
            )}
          </nav>
          <h1>{listTitle(query)}</h1>
          <p>
            {total} {total === 1 ? "ruta" : "rutas"} {prov?.intro ?? `en ${where}, con distancia, desnivel, agua y si puedes ir con tu perro.`}
          </p>
          {hero && (
            <span className="credit hide-m">
              {hero.caption} · <Credit photo={hero} />
            </span>
          )}
        </div>
      </section>
      <div className="toolbar">
        <div className="wrap">
          <Link className={`pill${!query.filter ? " on" : ""}`} href={`${base}${qs({})}`}>
            Todas{!query.filter ? ` · ${total}` : ""}
          </Link>
          {Object.entries(FILTERS).map(([key, f]) => {
            const Icon = FILTER_ICON[key];
            return (
              <Link key={key} className={`pill${query.filter === key ? " on" : ""}`} href={`${base}${qs({ filtro: key })}`}>
                {Icon && <Icon className="i s" aria-hidden />} {f.label}
                {query.filter === key ? ` · ${total}` : ""}
              </Link>
            );
          })}
          <span className="sort">
            Orden: <b>{query.near ? "más cerca" : "recomendadas"}</b>
          </span>
        </div>
      </div>
      <div className="wrap split">
        <div className="list">
          <p className="legend lg-list">{LEGEND}</p>
          {cards.length === 0 && (
            <div className="empty-list">
              No hemos encontrado rutas con estos filtros. <Link href={base}>Ver todas las rutas de {where}</Link>
            </div>
          )}
          {cards.map((m, i) => (
            <div key={m.id} style={{ display: "contents" }}>
              <RouteRow m={m} n={i + 1} />
              {i === 2 && (
                <div className="promo">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/icon.png" alt="" width={44} height={44} />
                  <div>
                    <b>Llévate las rutas de {where} sin conexión</b>
                    <span>La app te guía sin cobertura y te avisa del agua para tus perros.</span>
                  </div>
                  <Link className="btn btn-p btn-sm only-m no-ios" href="/app#instalar">
                    <Download className="i s" aria-hidden /> Instalar gratis (Android)
                  </Link>
                  <Link className="btn btn-o btn-sm ios-twin" href="/app#iphone">
                    <Mail className="i s" aria-hidden /> ¿Tienes iPhone?
                  </Link>
                  <SendToPhone className="btn btn-p btn-sm only-d" title={`Rutas de ${where}`} url={`${SITE}${base}`} />
                </div>
              )}
            </div>
          ))}
          {pages > 1 && (
            <nav className="pager" aria-label="Páginas">
              {page > 1 && (
                <Link className="btn btn-o" href={`${base}${qs({ filtro: query.filter, pagina: page - 1 > 1 ? page - 1 : undefined })}`}>
                  Anteriores
                </Link>
              )}
              <span className="muted">
                Página {page} de {pages}
              </span>
              {page < pages && (
                <Link className="btn btn-o" href={`${base}${qs({ filtro: query.filter, pagina: page + 1 })}`}>
                  Ver más rutas
                </Link>
              )}
            </nav>
          )}
        </div>
        <aside className="mapcol" aria-label="Mapa de las rutas">
          <div className="mapcard">
            <ShowcaseMap
              routes={cards.map((m, i) => ({ id: m.id, n: i + 1, title: m.title, href: m.href, start: m.start, path: m.path }))}
            />
            <div className="maplegend">
              <MapPin className="i s" aria-hidden /> Las {cards.length} rutas de esta página
            </div>
          </div>
        </aside>
      </div>
      <div className="wrap">
        <section className="faq">
          <h2>Preguntas frecuentes</h2>
          {faq.map(([q, a], i) => (
            <details key={q} open={i === 0}>
              <summary>
                {q}
                <ChevronDown className="i" aria-hidden />
              </summary>
              <p>{a}</p>
            </details>
          ))}
        </section>
        {prov?.seo && (
          <section className="seo">
            <h2 className="h3">Senderismo en {prov.name}</h2>
            <p>{prov.seo}</p>
          </section>
        )}
        <section className="sec tight" style={{ paddingBottom: 0 }}>
          <div className="head">
            <h2>{prov ? "Otras provincias" : "Por provincia"}</h2>
          </div>
          <ProvinceTiles counts={counts} photos={provPhotos} except={query.province} seven={!!prov} />
        </section>
      </div>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: ld([
            breadcrumbs(crumbs),
            {
              "@context": "https://schema.org",
              "@type": "ItemList",
              name: listTitle(query),
              numberOfItems: total,
              itemListElement: cards.map((m, i) => ({ "@type": "ListItem", position: i + 1, name: m.title, url: `${SITE}${m.href}` })),
            },
            faqPage(faq),
          ]),
        }}
      />
    </Showcase>
  );
}
