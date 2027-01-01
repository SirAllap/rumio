import Link from "next/link";
import {
  ArrowRight,
  BadgeCheck,
  BookOpen,
  CalendarDays,
  Camera,
  Car,
  Check,
  ChevronRight,
  CircleCheck,
  CircleParking,
  Clock,
  Cloud,
  CloudLightning,
  CloudRain,
  CloudSun,
  Dog,
  Droplets,
  Map as MapIcon,
  MessageSquare,
  Mountain,
  Navigation,
  Route as RouteIcon,
  ShieldCheck,
  Signpost,
  Smartphone,
  Snowflake,
  Sparkles,
  Star,
  Sun,
  Ticket,
  Trees,
  TrendingUp,
  TriangleAlert,
  Users,
} from "lucide-react";

import { AddPhoto } from "@/components/route/AddPhoto";
import { RouteOwnerActions } from "@/components/route/RouteOwnerActions";
import { RoutePhotoGrid } from "@/components/route/RoutePhotoGrid";
import { CommentSection } from "@/components/social/CommentSection";
import { ConditionSection } from "@/components/social/ConditionSection";
import { LikeSaveBar } from "@/components/social/LikeSaveBar";
import { ReportButton } from "@/components/social/ReportButton";
import { ReviewSection } from "@/components/social/ReviewSection";
import { TripReportSection } from "@/components/social/TripReportSection";
import { kmlDownloadUrl } from "@/lib/api";
import type { Review } from "@/lib/types";
import {
  forecast,
  nearbyRoutes,
  routeReviews,
  type Forecast,
  type ShowcaseRouteDetail,
} from "@/lib/showcase/data";
import { AREA, HOW } from "@/lib/showcase/editorial";
import { climb, distanceKm, figures, hm, km, km1, smooth, walkHours } from "@/lib/showcase/figures";
import { coverPhoto, loadCards, routePhotos } from "@/lib/showcase/load";
import { DIFF, dogsRefused, needsPermit, provinceName, routeTitle, TYPE, parkingFacts } from "@/lib/showcase/model";
import type { Photo } from "@/lib/showcase/photos";

import { RouteCard } from "./cards";
import { appLink, Credit, Header, Pic, Qr, SITE, Showcase } from "./chrome";
import { CopyCoords, GpxButton, SaveButton, SendToPhone, ShareAction } from "./client";
import { breadcrumbs, ld } from "./seo";
import ShowcaseMap from "./ShowcaseMap";

const MONTHS = "EFMAMJJASOND".split("");
const MONTH_NAMES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const WEEKDAY = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
const WEEKDAY_LONG = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
const HL_ICONS = [Trees, Camera, Droplets, Mountain, Sparkles];

/** The showcase layout is for public walking/hiking routes in Andalucía; other routes keep the classic page. */
export function isShowcaseRoute(r: { region?: string | null; activity_type: string; is_public?: boolean }): boolean {
  return r.region === "andalucia" && (r.activity_type === "hiking" || r.activity_type === "walking") && r.is_public !== false;
}

function weatherIcon(code: number) {
  if (code <= 1) return Sun;
  if (code <= 3) return CloudSun;
  if (code === 45 || code === 48) return Cloud;
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return Snowflake;
  if (code >= 95) return CloudLightning;
  if (code >= 51) return CloudRain;
  return CloudSun;
}

function monthList(ms: number[]): string {
  const names = ms.map((m) => MONTH_NAMES[m - 1]);
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} y ${names[names.length - 1]}`;
}

export function routeSummary(r: ShowcaseRouteDetail) {
  const { title, code } = routeTitle(r);
  const f = figures({ id: r.id, route_type: r.route_type, distance_km: r.distance_km, elevation_profile: r.elevation_profile, duration_min: r.duration_min, elevation_gain_m: r.elevation_gain_m });
  const c = climb(r.elevation_profile);
  const lede = r.guide?.summary || r.featured_blurb || r.description || "";
  return { title, code, f, c, lede };
}

function Plan({ r, fc, hours }: { r: ShowcaseRouteDetail; fc: Forecast | null; hours: number }) {
  const start = r.guide?.start;
  const park = r.parking;
  const lat = start?.lat ?? r.start_point?.coordinates[1];
  const lng = start?.lng ?? r.start_point?.coordinates[0];
  const town = AREA[r.id] ?? provinceName(r.province);
  let tip: React.ReactNode = null;
  let good = true;
  if (fc?.days.length) {
    const today = new Date(`${fc.days[0].date}T12:00:00`);
    const satIdx = fc.days.findIndex((d) => new Date(`${d.date}T12:00:00`).getDay() === 6);
    const i = satIdx >= 0 ? satIdx : 0;
    const d = fc.days[i];
    const dayName = i === 0 ? "Hoy" : WEEKDAY_LONG[new Date(`${d.date}T12:00:00`).getDay()];
    good = d.rain < 30 && d.tmax < 30;
    const [sh, sm] = d.sunset.split(":").map(Number);
    const need = Math.round((hours + 0.5) * 12) * 5; // stops included + margin, in minutes
    const latest = sh * 60 + sm - need;
    const latestTxt = latest > 7 * 60 ? `${Math.floor(latest / 60)}:${String(latest % 60).padStart(2, "0")}` : null;
    tip = (
      <>
        <b>
          {dayName}: {good ? "buen día" : "mejor otro día"}.
        </b>{" "}
        {d.tmax}° de máxima y {d.rain}% de lluvia. Anochece a las {d.sunset}
        {latestTxt ? `: con paradas, empieza antes de las ${latestTxt}.` : "."}
        {d.tmax >= 28 ? " Hace calor: sal temprano y lleva mucha agua." : ""}
      </>
    );
    void today;
  }
  return (
    <section className="plan" aria-label="Tiempo y aparcamiento">
      <div className="pl-wx">
        <h2 className="h3">
          <CloudSun className="i" aria-hidden /> El tiempo{town ? ` en ${town}` : ""}
        </h2>
        {fc ? (
          <>
            <div className="wxd">
              {fc.days.map((d, i) => {
                const Icon = weatherIcon(d.code);
                return (
                  <div key={d.date}>
                    <span>{i === 0 ? "Hoy" : WEEKDAY[new Date(`${d.date}T12:00:00`).getDay()]}</span>
                    <Icon className="i" aria-hidden />
                    <b>{d.tmax}°</b>
                    <em>mín {d.tmin}°</em>
                    <em>{d.rain}% lluvia</em>
                  </div>
                );
              })}
            </div>
            <p className="pl-tip">
              {good ? <CircleCheck className="i s" aria-hidden /> : <TriangleAlert className="i s" aria-hidden />}
              <span>{tip}</span>
            </p>
            <p className="src">Previsión de Open-Meteo, actualizada cada hora</p>
          </>
        ) : (
          <p className="src">La previsión no está disponible ahora mismo.</p>
        )}
      </div>
      <div className="pl-park">
        <h2 className="h3">
          <CircleParking className="i" aria-hidden /> Dónde empezar y aparcar
        </h2>
        <p>{[start?.text, start?.parking ? `Aparcamiento: ${start.parking}.` : ""].filter(Boolean).join(" ") || "El inicio está marcado en el mapa."}</p>
        {park?.lat !== undefined && (
          <p>
            <a href={`https://www.google.com/maps/dir/?api=1&destination=${park.lat},${park.lng}`} rel="noopener">
              {park.name ?? "Aparcamiento más cercano"}
            </a>
            {`: ${parkingFacts(park)}.`}
          </p>
        )}
        {park?.lat === undefined && !start?.parking && lat !== undefined && lng !== undefined && (
          <p>
            <a href={`https://www.google.com/maps/search/aparcamiento/@${lat},${lng},16z`} rel="noopener">
              Buscar dónde aparcar cerca del inicio
            </a>
          </p>
        )}
        <p className="src">Aún no tenemos datos de cuánto se llena. Si has ido, cuéntalo desde la app.</p>
        {lat !== undefined && lng !== undefined && (
          <>
            <CopyCoords lat={lat} lng={lng} />
            <div className="pl-btns">
              <a className="btn btn-o btn-sm" href={`https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`} rel="noopener">
                <Car className="i s" aria-hidden /> Google Maps
              </a>
              <a className="btn btn-o btn-sm" href={`https://waze.com/ul?ll=${lat},${lng}&navigate=yes`} rel="noopener">
                <Navigation className="i s" aria-hidden /> Waze
              </a>
            </div>
          </>
        )}
      </div>
    </section>
  );
}

function DogCard({ r }: { r: ShowcaseRouteDetail }) {
  const d = r.dogs;
  const g = r.guide ?? {};
  const refused = dogsRefused(r) || !!d?.banned;
  const items: { ok: boolean; icon: typeof Dog; t: string; s: string }[] = [];
  if (refused) {
    items.push({
      ok: false,
      icon: TriangleAlert,
      t: "No se admiten perros",
      s: d?.area ? `Norma del espacio protegido: ${d.area}.` : (g.facts?.dogs ?? "Según la normativa del espacio protegido."),
    });
  } else {
    items.push({
      ok: true,
      icon: CircleCheck,
      t: "Admitidos, siempre atados",
      s: d?.area ? `Norma general de ${d.area}.` : "En los espacios naturales de Andalucía deben ir atados.",
    });
  }
  if (d) {
    const guideNoWater = (g.facts?.water ?? "").startsWith("Sin");
    if (d.water_km.length && !guideNoWater) {
      items.push({
        ok: true,
        icon: Droplets,
        t: "Agua en el camino",
        s: `Fuentes o arroyos cerca del km ${d.water_km.slice(0, 5).map((x) => x.toFixed(1).replace(".", ",")).join(", ")}. Lleva también agua para ellos.`,
      });
    } else if (d.river_km > 0.5 && !guideNoWater) {
      items.push({ ok: true, icon: Droplets, t: "Río o arroyo al lado", s: "Mejor que beban de tu botella que de remansos con agua quieta." });
    } else {
      items.push({
        ok: false,
        icon: Droplets,
        t: "Lleva agua para ellos",
        s: g.facts?.water ? `${g.facts.water}.` : "No hay fuentes marcadas en el recorrido.",
      });
    }
    if (d.longest_dry_km && d.longest_dry_km >= 3) {
      items.push({ ok: false, icon: TriangleAlert, t: `Tramo largo sin agua: ${km(d.longest_dry_km)}`, s: "En días de calor, evita las horas centrales." });
    }
    if (d.pasture || d.carry) {
      items.push({
        ok: false,
        icon: TriangleAlert,
        t: d.carry ? `Pasos canadienses: ${d.carry}` : "Zona de ganado",
        s: d.carry ? "Hay que cogerlos en brazos para cruzarlos. Con ganado cerca, correa corta." : "Con ganado cerca, correa corta y distancia.",
      });
    } else {
      items.push({ ok: true, icon: ShieldCheck, t: "Sin pasos canadienses ni pastos marcados", s: "Dato de OpenStreetMap, aún sin confirmar sobre el terreno." });
    }
    if (d.cliffs) items.push({ ok: false, icon: TriangleAlert, t: "Tramos junto a cortados", s: "Correa corta en los miradores y bordes." });
    if (d.roads) items.push({ ok: false, icon: Car, t: `Cruza ${d.roads === 1 ? "una carretera" : `${d.roads} carreteras`}`, s: "Atención en los cruces." });
    if (d.pine) {
      items.push({
        ok: false,
        icon: TriangleAlert,
        t: "Procesionaria (enero a abril)",
        s: "Hay pinar en el recorrido: si ves bolsones blancos en los pinos, aleja a los perros. Sus pelos son muy urticantes.",
      });
    }
    items.push(
      d.shade
        ? { ok: true, icon: Trees, t: "Con sombra", s: "Aun así, en verano evita las horas centrales." }
        : { ok: false, icon: Sun, t: "Poca sombra", s: "En verano, sal muy temprano: el suelo quema." },
    );
  } else {
    items.push({ ok: false, icon: Dog, t: "Aún sin comprobar para perros", s: "No hemos revisado agua, ganado ni cortados en esta ruta." });
  }
  return (
    <section className="rs">
      <h2>
        <Dog className="i l" aria-hidden /> Si vas con perros
      </h2>
      <div className="dogcard dl1">
        {items.map((it) => (
          <div key={it.t} className={`dg ${it.ok ? "ok" : "warn"}`}>
            <it.icon className="i" aria-hidden />
            <div>
              <b>{it.t}</b>
              <span>{it.s}</span>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

function ProfileChart({ r, one, from, to }: { r: ShowcaseRouteDetail; one: string; from: string; to: string }) {
  const prof = r.elevation_profile;
  if (!prof || prof.length < 10) return null;
  const sm = smooth(prof);
  const W = 760;
  const H = 140;
  const mx = prof[prof.length - 1][0] || 1;
  const lo = Math.min(...sm.map((p) => p[1]));
  const hi = Math.max(...sm.map((p) => p[1]));
  const span = hi - lo || 1;
  const pts = sm.map(([x, y]) => [(x / mx) * W, H - 8 - ((y - lo) / span) * (H - 24)]);
  const line = pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const area = `M0,${H} L${pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" L")} L${W},${H} Z`;
  const c = climb(prof)!;
  const linear = r.route_type === "point_to_point";
  const up = linear ? c[0] : routeSummary(r).f.up;
  // A loop or a there-and-back comes down what it goes up.
  const down = linear ? c[1] : up;
  return (
    <div className="prof">
      <div className="top">
        <b>Perfil de altitud{linear ? " (un sentido)" : ""}</b>
        <span>
          {Math.round(lo)} m → {Math.round(hi)} m · +{up} m / −{down} m
        </span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={`Perfil: de ${Math.round(lo)} a ${Math.round(hi)} metros en ${one}`}>
        <defs>
          <linearGradient id="gp" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#7a6a55" stopOpacity=".30" />
            <stop offset="1" stopColor="#7a6a55" stopOpacity=".03" />
          </linearGradient>
        </defs>
        <path d={area} fill="url(#gp)" />
        <polyline points={line} fill="none" stroke="var(--text)" strokeWidth={2} strokeLinejoin="round" />
      </svg>
      <div className="axis">
        <span>{from} · 0 km</span>
        <span>{km(r.distance_km / 2)}</span>
        <span>
          {to} · {one}
        </span>
      </div>
    </div>
  );
}

function Reviews({ reviews }: { reviews: Review[] }) {
  if (!reviews.length) {
    return (
      <div className="empty-rev">
        <div className="er-ic">
          <MessageSquare className="i l" aria-hidden />
        </div>
        <div>
          <b>Aún no hay opiniones</b>
          <p className="muted">¿Has ido hace poco? Cuenta cómo estaba el camino (barro, río crecido, árboles caídos) y si fuiste con perros.</p>
        </div>
        <a className="btn btn-o btn-sm" href="#comunidad">
          <MessageSquare className="i s" aria-hidden /> Escribir opinión
        </a>
      </div>
    );
  }
  return (
    <div className="revs">
      {reviews.slice(0, 3).map((rv) => (
        <div key={rv.id} className="rev">
          <div className="rv-h">
            <b>{rv.user}</b>
            <span className="stars" aria-label={`${rv.rating} de 5`}>
              {Array.from({ length: 5 }, (_, i) => (
                <Star key={i} className={`i s${i < rv.rating ? "" : " o"}`} aria-hidden fill={i < rv.rating ? "currentColor" : "none"} />
              ))}
            </span>
            <span className="muted">{new Date(rv.created_at).toLocaleDateString("es-ES", { month: "long", year: "numeric" })}</span>
          </div>
          {rv.body && <p>{rv.body}</p>}
        </div>
      ))}
    </div>
  );
}

export async function ShowcaseRoutePage({ r }: { r: ShowcaseRouteDetail }) {
  const { title, code, f, c, lede } = routeSummary(r);
  const g = r.guide ?? {};
  const facts = g.facts ?? {};
  const start = r.start_point?.coordinates as [number, number] | undefined;
  const provKey = r.province ?? "";
  const prov = provinceName(provKey);
  const area = AREA[r.id];
  const how = HOW[r.id]?.mode;
  const linear = r.route_type === "point_to_point";
  const iv = linear && how === "iv";
  const [diffLabel, diffColor] = DIFF[r.difficulty] ?? DIFF.moderate;
  const unrated = !Object.keys(g).length && !c;
  const one = km(r.distance_km);
  const total = km1(f.distanceKm);
  const hours = f.hours;
  const tOne = c ? hm(walkHours(r.distance_km, c[0])) : f.time;
  const tBack = c ? hm(walkHours(r.distance_km, c[1])) : f.time;
  const kindLine = linear
    ? iv
      ? "Lineal: vuelta por el mismo camino"
      : how === "ida"
        ? "Lineal: solo ida"
        : "Lineal"
    : (TYPE[r.route_type] ?? "");
  const permit = facts.permit ?? "";

  const [fc, reviews, near, p0, p1] = await Promise.all([
    start ? forecast(start[1], start[0]) : Promise.resolve(null),
    routeReviews(r.id),
    nearbyRoutes(r.id),
    coverPhoto(r, 1600),
    routePhotos(r).length > 1 ? coverPhoto(r, 960, 1) : Promise.resolve(null as Photo | null),
  ]);
  const nearCards = await loadCards(near.slice(0, 4), { from: start, width: 480 });
  const second = p1 && p1.src !== p0?.src ? p1 : null;
  const photoCount = [p0, second].filter(Boolean).length;

  const crumbs: [string, string][] = [
    ["Inicio", "/"],
    ["Andalucía", "/rutas"],
    ...(provKey ? ([[prov, `/rutas/${provKey}`]] as [string, string][]) : []),
    [title, `/routes/${r.id}`],
  ];
  const chips: { icon: typeof Dog; label: string; strong?: boolean }[] = [];
  if (!dogsRefused(r) && !r.dogs?.banned) chips.push({ icon: Dog, label: "Perros: atados", strong: true });
  if (r.dogs?.water && !(facts.water ?? "").startsWith("Sin")) chips.push({ icon: Droplets, label: "Agua en el camino" });
  if (r.dogs?.shade) chips.push({ icon: Trees, label: "Con sombra" });
  if (facts.signposted) chips.push({ icon: Signpost, label: code ? `Señalizada · ${code}` : "Señalizada" });
  chips.push(needsPermit(r) ? { icon: Ticket, label: permit.startsWith("Entrada") ? "Con entrada" : "Con permiso" } : { icon: CircleCheck, label: "Sin permiso" });

  const warnings = [
    ...(iv && !(g.warnings ?? []).some((w) => /lineal|ida y vuelta/i.test(w))
      ? [`Es lineal: si haces ida y vuelta son ${total}. Si solo quieres la ida, deja un coche al final.`]
      : []),
    ...(g.warnings ?? []),
  ];
  const months = facts.best_months ?? [];
  const firstDiff = (
    <span className={`diff${unrated ? " un" : ""}`} style={{ "--c": unrated ? "unrated" : diffColor } as React.CSSProperties}>
      {unrated ? "Sin valorar" : diffLabel}
    </span>
  );
  const routeUrl = `${SITE}/routes/${r.id}`;
  const thumb = r.thumbnail;

  return (
    <Showcase header={<Header active="rutas" route />}>
      <div className="wrap">
        <nav className="crumb rcrumb" aria-label="Migas de pan">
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
        {photoCount === 0 ? (
          <div className="gal gal1">
            <a className="g1" href="#mapa">
              <Pic photo={null} fallback={thumb} alt={`Mapa del recorrido de ${title}`} />
              <span className="maptag">
                <MapIcon className="i s" aria-hidden /> Ver mapa
              </span>
            </a>
          </div>
        ) : (
        <div className="gal gal3">
          <div className="g1">
            <Pic photo={p0} fallback={thumb} alt={p0?.caption ?? `Mapa del recorrido de ${title}`} />
            {p0 && (
              <span className="cap">
                <Credit photo={p0} />
              </span>
            )}
            {photoCount > 0 && (
              <a className="all" href="#mapa">
                <MapIcon className="i s" aria-hidden /> Ver mapa
              </a>
            )}
          </div>
          <div>
            {second ? (
              <>
                <Pic photo={second} alt={second.caption} />
                <span className="cap">
                  {second.caption} · <Credit photo={second} prefix="" />
                </span>
              </>
            ) : (
              <Pic photo={null} fallback={thumb} alt={`Mapa del recorrido de ${title}`} />
            )}
          </div>
          <a className="g3" href="#mapa">
            <Pic photo={null} fallback={thumb} alt={`Mapa del recorrido de ${title}`} />
            <span className="maptag">
              <MapIcon className="i s" aria-hidden /> Ver mapa
            </span>
          </a>
        </div>
        )}
      </div>
      <div className="wrap rgrid">
        <div className="rmain">
          <div className="rkick">
            {firstDiff}
            {kindLine && (
              <>
                <span>·</span>
                <span>{kindLine}</span>
              </>
            )}
            <span>·</span>
            <span>{[area, prov].filter(Boolean).join(", ")}</span>
          </div>
          <h1 className="rh1">{title}</h1>
          <p className="byline">
            {Object.keys(g).length ? (
              <>
                <BadgeCheck className="i s" aria-hidden /> Guía del equipo de Rumio · <a href="#fuentes">Fuentes</a>
              </>
            ) : (
              <>Trazado de OpenStreetMap · {r.reviews_count ? `${r.reviews_count} opiniones` : "sin opiniones todavía"}</>
            )}
          </p>
          <div className="kpis">
            <div className="kpi">
              <div className="ic">
                <RouteIcon className="i" aria-hidden />
              </div>
              <div>
                <b>{total}</b>
                <span>{iv ? "Ida y vuelta" : how === "ida" ? "Solo ida" : linear ? "Por sentido" : (TYPE[r.route_type] ?? "Distancia")}</span>
              </div>
            </div>
            <div className="kpi">
              <div className="ic">
                <Clock className="i" aria-hidden />
              </div>
              <div>
                <b>{f.estimated ? `≈${f.time}` : f.time}</b>
                <span>Con paradas{iv ? ", ida y vuelta" : ""}</span>
              </div>
            </div>
            <div className="kpi">
              <div className="ic">
                <TrendingUp className="i" aria-hidden />
              </div>
              <div>
                <b>{f.up ? `+${f.up} m` : "—"}</b>
                <span>Subida{iv ? ", ida y vuelta" : ""}</span>
              </div>
            </div>
            <div className="kpi">
              <div className="ic">
                <Mountain className="i" aria-hidden />
              </div>
              <div>
                <b>{unrated ? "Sin valorar" : diffLabel}</b>
                <span>Dificultad</span>
              </div>
            </div>
          </div>
          {iv && c && (
            <p className="kpinote">
              Ida: {one}, +{c[0]} m, {tOne}. Vuelta: {tBack}. Tiempos con paradas.
            </p>
          )}
          {lede && <p className="lede">{lede}</p>}
          <div className="chips">
            {chips.map((ch) => (
              <span key={ch.label} className={`tg${ch.strong ? " dogchip" : ""}`}>
                <ch.icon className="i" aria-hidden /> {ch.label}
              </span>
            ))}
          </div>
          <div className="mdo">
            <a className="btn btn-p btn-block no-ios" href={appLink(r.id)} data-cta="open">
              <Smartphone className="i s" aria-hidden /> Abrir en la app
            </a>
            <p className="mdo-sub">Gratis · te guía sin cobertura · Android · GPX con cuenta gratis</p>
            <div className="mdo-row">
              <GpxButton id={r.id} className="btn btn-o btn-sm" />
              <SaveButton id={r.id} className="btn btn-o btn-sm" />
              <ShareAction title={title} className="btn btn-o btn-sm" />
            </div>
            <p className="ios-only">
              <Smartphone className="i s" aria-hidden /> La app aún no está en iPhone. Descarga el GPX para llevarla en tu app de mapas.
            </p>
          </div>
          <Plan r={r} fc={fc} hours={hours} />

          {(g.highlights?.length ?? 0) > 0 && (
            <section className="rs">
              <h2>Lo mejor de la ruta</h2>
              <div className="hl">
                {g.highlights!.map((h, i) => {
                  const Icon = HL_ICONS[i % HL_ICONS.length];
                  return (
                    <div key={h}>
                      <Icon className="i" aria-hidden />
                      <span>{h}</span>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
          <DogCard r={r} />

          <section className="rs" id="mapa">
            <h2>Mapa y perfil</h2>
            <div className="rmap">
              <ShowcaseMap
                numbered={false}
                routes={[{ id: r.id, n: 1, title, href: `/routes/${r.id}`, start: start ?? null, path: r.path?.coordinates ?? null }]}
              />
            </div>
            <ProfileChart r={r} one={one} from="Inicio" to="Final" />
          </section>

          <section className="rs">
            <h2>Antes de ir</h2>
            <div className="facts">
              {months.length > 0 && (
                <div className="fact wide">
                  <div className="ic">
                    <CalendarDays className="i" aria-hidden />
                  </div>
                  <div>
                    <div className="k">Mejor época</div>
                    <p>
                      <b>{monthList(months).replace(/^./, (x) => x.toUpperCase())}.</b> {facts.season ?? ""}
                    </p>
                    <div className="months" role="img" aria-label={`Meses recomendados: ${monthList(months)}`}>
                      {MONTHS.map((m, i) => (
                        <span key={i} className={months.includes(i + 1) ? "on" : ""}>
                          {m}
                          {months.includes(i + 1) && <i>✓</i>}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              )}
              <div className="fact">
                <div className="ic">
                  <Ticket className="i" aria-hidden />
                </div>
                <div>
                  <div className="k">Permiso</div>
                  <p>{permit || "No consta que haga falta."}</p>
                </div>
              </div>
              <div className="fact">
                <div className="ic">
                  <Clock className="i" aria-hidden />
                </div>
                <div>
                  <div className="k">Cuánto tiempo</div>
                  <p>
                    {iv && c ? `${tOne} de ida y ${tBack} de vuelta: ${f.time} con paradas.` : `${f.estimated ? "Unas " : ""}${f.time} con paradas.`}{" "}
                    {facts.duration_text ?? ""}
                  </p>
                </div>
              </div>
              <div className="fact wide">
                <div className="ic">
                  <Users className="i" aria-hidden />
                </div>
                <div>
                  <div className="k">Cuánta gente la hace</div>
                  <p>
                    {r.crowd?.count
                      ? `${r.crowd.count} ${r.crowd.count === 1 ? "persona la ha hecho" : "personas la han hecho"} con Rumio${
                          r.crowd.median_min ? `; tardaron unas ${hm(r.crowd.median_min / 60)}` : ""
                        }.`
                      : "Aún sin datos de afluencia en Rumio."}
                  </p>
                </div>
              </div>
            </div>
            {warnings.length > 0 && (
              <div className="note">
                <TriangleAlert className="i" aria-hidden />
                <div>
                  <b>Ten en cuenta</b>
                  <ul>
                    {warnings.map((w) => (
                      <li key={w}>{w}</li>
                    ))}
                  </ul>
                </div>
              </div>
            )}
          </section>

          {(g.stages?.length ?? 0) > 0 && (
            <section className="rs">
              <h2>La ruta por tramos</h2>
              <ol className="tl">
                {g.stages!.map((s, i) => (
                  <li key={s.title}>
                    <span className="n">{i + 1}</span>
                    <div>
                      <b>{s.title}</b>
                      <p>{s.text}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </section>
          )}

          <section className="rs" id="opiniones">
            <h2>Opiniones y estado del sendero</h2>
            {r.latest_condition && (
              <div className="note">
                <CircleCheck className="i" aria-hidden />
                <div>
                  <b>Último aviso: {r.latest_condition.status_label}</b>
                  {r.latest_condition.note && <p>{r.latest_condition.note}</p>}
                  <p className="muted">{new Date(r.latest_condition.created_at).toLocaleDateString("es-ES")}</p>
                </div>
              </div>
            )}
            <Reviews reviews={reviews} />
          </section>

          <section className="rs" id="fuentes">
            <h2>Fuentes</h2>
            <ul className="srcs">
              {(g.sources ?? []).map((s) => (
                <li key={s.url}>
                  <BookOpen className="i s" aria-hidden />
                  <span>
                    <a href={s.url} rel="noopener">
                      {s.title}
                    </a>
                  </span>
                </li>
              ))}
              <li>
                <MapIcon className="i s" aria-hidden />
                <span>
                  Trazado, distancia y altitud: <a href="https://www.openstreetmap.org/copyright" rel="noopener">OpenStreetMap</a>. Desnivel
                  calculado del perfil suavizado.
                </span>
              </li>
              <li>
                <CloudSun className="i s" aria-hidden />
                <span>
                  Previsión del tiempo: <a href="https://open-meteo.com/" rel="noopener">Open-Meteo</a>.
                </span>
              </li>
              <li>
                <Camera className="i s" aria-hidden />
                <span>Fotos de colaboradores de Google Maps, cada una con su autor.</span>
              </li>
            </ul>
          </section>

          <section className="rs community" id="comunidad" lang="en">
            <h2 lang="es">Comunidad</h2>
            <div className="comm-inner space-y-6">
              <div className="flex flex-wrap items-center gap-2">
                <RouteOwnerActions routeId={r.id} owner={r.user} />
                <LikeSaveBar
                  routeId={r.id}
                  initialLikes={r.likes_count}
                  initialLiked={r.is_liked}
                  initialSaved={r.is_saved}
                  initialCompleted={r.is_completed}
                />
                <a className="text-sm underline" href={kmlDownloadUrl(r.id)}>
                  KML
                </a>
                <ReportButton targetType="route" targetId={r.id} label="route" />
              </div>
              <div>
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="text-sm font-bold">Photos</h3>
                  <AddPhoto routeId={r.id} />
                </div>
                {r.photos.length > 0 && <RoutePhotoGrid photos={r.photos as never} routeTitle={title} />}
              </div>
              <ConditionSection routeId={r.id} />
              <TripReportSection routeId={r.id} />
              <ReviewSection routeId={r.id} ratingAvg={r.rating_avg} ratingCount={r.reviews_count} myRating={r.my_rating} />
              <CommentSection routeId={r.id} />
            </div>
          </section>
        </div>
        <aside className="side" aria-label="Hacer esta ruta">
          <div className="do">
            <h2 className="h3">Hacer esta ruta</h2>
            <p className="sub">Síguela con la app de Rumio en tu móvil: te guía paso a paso, también sin cobertura.</p>
            <SendToPhone className="btn btn-p btn-block only-d" title={title} url={routeUrl} />
            <a className="btn btn-p btn-block only-m no-ios" href={appLink(r.id)} data-cta="open">
              <Smartphone className="i s" aria-hidden /> Abrir en la app
            </a>
            <p className="apknote center">Te llega el enlace por WhatsApp o email. App gratis para Android.</p>
            <ul>
              <li>
                <Check className="i s" aria-hidden /> Navegación giro a giro
              </li>
              <li>
                <Check className="i s" aria-hidden /> Funciona sin cobertura
              </li>
              <li>
                <Check className="i s" aria-hidden /> Aviso si te sales del camino
              </li>
              <li>
                <Check className="i s" aria-hidden /> Fuentes y sombra en el mapa
              </li>
            </ul>
            <div className="qr">
              <Qr url={routeUrl} />
              <div>
                <b>O escanea con el móvil</b>
                <br />
                <span>Se abre esta ruta en el móvil, con el botón para abrirla en la app.</span>
              </div>
            </div>
            <div className="hr" />
            <GpxButton id={r.id} className="btn btn-o btn-block">
              Descargar GPX (cuenta gratis)
            </GpxButton>
            <p className="gpxnote">Para Garmin, Wikiloc u otras apps.</p>
            <p className="ios">
              <Smartphone className="i s" aria-hidden /> <span>¿Tienes iPhone? La app aún no está; descarga el GPX.</span>
            </p>
          </div>
          <div className="acts">
            <SaveButton id={r.id} />
            <ShareAction title={title} />
            <a href="#comunidad">
              <MessageSquare className="i" aria-hidden /> Opinar
            </a>
          </div>
        </aside>
      </div>
      {nearCards.length > 0 && (
        <div className="wrap">
          <section className="sec tight">
            <div className="head">
              <div>
                <h2>Rutas cerca de esta</h2>
                <p className="muted">Ordenadas por distancia desde el inicio.</p>
              </div>
              {provKey && (
                <Link className="link" href={`/rutas/${provKey}`}>
                  Todas las de {prov} <ArrowRight className="i s" aria-hidden />
                </Link>
              )}
            </div>
            <div className="grid4">
              {nearCards
                .sort((a, b) => (start && a.start && b.start ? distanceKm(start, a.start) - distanceKm(start, b.start) : 0))
                .map((m) => (
                  <RouteCard key={m.id} m={m} />
                ))}
            </div>
          </section>
        </div>
      )}
      <div className="mbar">
        <div>
          <b>{title}</b>
          {total} · {f.time}
        </div>
        <a className="btn btn-p" href={appLink(r.id)} data-cta="open">
          <Smartphone className="i s" aria-hidden /> Abrir en la app
        </a>
        <GpxButton id={r.id} className="btn btn-p ioscta">
          Guardar GPX
        </GpxButton>
      </div>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: ld([
            breadcrumbs(crumbs),
            {
              "@context": "https://schema.org",
              "@type": "TouristAttraction",
              name: title,
              description: lede || undefined,
              url: routeUrl,
              isAccessibleForFree: true,
              publicAccess: true,
              touristType: ["Senderismo"],
              ...(start ? { geo: { "@type": "GeoCoordinates", latitude: start[1], longitude: start[0] } } : {}),
              address: { "@type": "PostalAddress", addressRegion: prov || undefined, addressCountry: "ES" },
              additionalProperty: [
                { "@type": "PropertyValue", name: "Distancia", value: f.distanceLabel },
                ...(f.up ? [{ "@type": "PropertyValue", name: "Desnivel positivo", value: `${f.up} m` }] : []),
                { "@type": "PropertyValue", name: "Dificultad", value: unrated ? "Sin valorar" : diffLabel },
              ],
              ...(r.rating_avg != null && r.reviews_count > 0
                ? {
                    aggregateRating: {
                      "@type": "AggregateRating",
                      ratingValue: r.rating_avg,
                      reviewCount: r.reviews_count,
                      bestRating: 5,
                      worstRating: 1,
                    },
                  }
                : {}),
            },
          ]),
        }}
      />
    </Showcase>
  );
}
