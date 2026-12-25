import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  Camera,
  Clock,
  CloudSun,
  Dog,
  Download,
  Droplets,
  Footprints,
  Mail,
  Map as MapIcon,
  Mountain,
  Navigation,
  Route as RouteIcon,
  Search,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trees,
  WifiOff,
} from "lucide-react";

import { featuredRoutes, listShowcase, provinceCounts, regionCount, routeDetails } from "@/lib/showcase/data";
import { APP, PROVINCES, PROVINCE_ROUTE_PHOTO } from "@/lib/showcase/editorial";
import { coverPhoto, loadCards } from "@/lib/showcase/load";
import { placePhoto, type Photo } from "@/lib/showcase/photos";

import { RouteCard } from "./cards";
import { Credit, Header, Pic, Qr, SITE, Showcase } from "./chrome";
import { NearMe, SendToPhone } from "./client";

const CATS = [
  { icon: Dog, title: "Con tu perro", sub: "Agua, sombra y sin prohibiciones", href: "/rutas?filtro=con-perro", route: 318, idx: 0 },
  { icon: Droplets, title: "Ríos y cascadas", sub: "Para los días de calor", href: "/rutas?filtro=con-agua", route: 1140, idx: 1 },
  { icon: Mountain, title: "Grandes cumbres", sub: "Sierra Nevada y más", href: "/rutas?filtro=dificiles", route: 593, idx: 0 },
  { icon: Footprints, title: "En familia", sub: "Fáciles, menos de 2 h", href: "/rutas?filtro=cortas", route: 1139, idx: 1 },
];

const FEATS = [
  { icon: Navigation, t: "Te guía paso a paso", s: "Avisos de giro y si te sales del camino." },
  { icon: WifiOff, t: "Sin cobertura", s: "Descarga la ruta y olvídate de la señal." },
  { icon: CalendarDays, t: "Plan del día", s: "Hora de salida, coche, calor y si te da tiempo." },
  { icon: Dog, t: "Pensada para perros", s: "Agua, sombra, ganado y normas." },
  { icon: Footprints, t: "Pasos y resumen", s: "Km, desnivel, ritmo y tus récords." },
  { icon: Camera, t: "Fotos en el mapa", s: "Las tuyas y las de otros senderistas." },
];

export interface ProvincePic {
  photo: Photo | null;
  /** Map image of a route in the province, shown when there is no photo. */
  thumb: string | null;
}

export async function provincePhotos(): Promise<Record<string, ProvincePic>> {
  const details = await routeDetails(Object.values(PROVINCE_ROUTE_PHOTO));
  const out = await Promise.all(
    PROVINCES.map(async (p) => {
      const rid = PROVINCE_ROUTE_PHOTO[p.key];
      const d = rid ? details.get(rid) : undefined;
      const [photo, top] = await Promise.all([
        rid ? coverPhoto(d, 480) : placePhoto(p.photo.place, p.photo.caption, p.photo.index, 480),
        d?.thumbnail ? null : listShowcase({ province: p.key }),
      ]);
      const thumb = d?.thumbnail ?? top?.results.find((r) => r.thumbnail)?.thumbnail ?? null;
      return [p.key, { photo, thumb }] as const;
    }),
  );
  return Object.fromEntries(out);
}

export function ProvinceTiles({
  counts,
  photos,
  except,
  seven = false,
}: {
  counts: Record<string, number>;
  photos: Record<string, ProvincePic>;
  except?: string;
  seven?: boolean;
}) {
  return (
    <div className={`provs${seven ? " seven" : ""}`}>
      {PROVINCES.filter((p) => p.key !== except).map((p) => (
        <Link key={p.key} className="prov" href={`/rutas/${p.key}`}>
          <Pic
            photo={photos[p.key]?.photo ?? null}
            fallback={photos[p.key]?.thumb}
            alt={photos[p.key]?.photo?.caption ?? `Mapa de una ruta de ${p.name}`}
          />
          <b>{p.name}</b>
          <span>{counts[p.key] ? `${counts[p.key]} rutas` : "Ver rutas"}</span>
        </Link>
      ))}
    </div>
  );
}

export async function HomeShowcase() {
  const featured = await featuredRoutes();
  const [cards, counts, total, provPhotos, details] = await Promise.all([
    loadCards(featured.slice(0, 8)),
    provinceCounts(),
    regionCount(),
    provincePhotos(),
    routeDetails([65, 596, 318, ...CATS.map((c) => c.route)]),
  ]);
  const [hero, final, ...catPhotos] = await Promise.all([
    coverPhoto(details.get(65), 1600),
    coverPhoto(details.get(596), 1600),
    ...CATS.map((c) => coverPhoto(details.get(c.route), 480, c.idx)),
  ]);
  const guided = featured.length;
  const appMap = details.get(318)?.thumbnail ?? null;

  return (
    <Showcase header={<Header over />}>
      <section className={`hero${hero ? "" : " nopic"}`}>
        {hero && <div className="bg" style={{ backgroundImage: `url(${hero.src})` }} />}
        <div className="wrap heroin">
          <h1>Las mejores rutas de senderismo de Andalucía</h1>
          <p className="sub">
            Con agua, sombra, aparcamiento y si puedes ir con tu perro. Elige aquí tu ruta y síguela con la app, aunque no haya
            cobertura.
          </p>
          <form className="search" action="/rutas" role="search">
            <label className="f">
              <Search className="i" aria-hidden />
              <input name="q" aria-label="Buscar por pueblo, parque natural o ruta" placeholder="Pueblo, parque o ruta" />
            </label>
            <NearMe className="f nearme" />
            <button className="btn btn-p" type="submit">
              Buscar
            </button>
          </form>
          <div className="quick">
            <Link href="/rutas?filtro=con-perro">
              <Dog className="i s" aria-hidden /> Con perro
            </Link>
            <Link href="/rutas?filtro=con-agua">
              <Droplets className="i s" aria-hidden /> Con agua
            </Link>
            <Link href="/rutas?filtro=circulares">
              <RouteIcon className="i s" aria-hidden /> Circulares
            </Link>
            <Link href="/rutas?filtro=cortas">
              <Clock className="i s" aria-hidden /> Menos de 2 h
            </Link>
            <Link className="hide-m" href="/rutas?filtro=con-sombra">
              <Trees className="i s" aria-hidden /> Con sombra
            </Link>
          </div>
        </div>
        {hero && (
          <span className="credit hide-m">
            Garganta Verde, Zahara de la Sierra · <Credit photo={hero} />
          </span>
        )}
      </section>
      <div className="statbar">
        <div className="wrap">
          {total > 0 && (
            <span>
              <b>{total}</b>rutas
            </span>
          )}
          <span>
            <b>{PROVINCES.length}</b>provincias
          </span>
          <span>
            <b>{guided}</b>con guía completa
          </span>
          <div className="sp">
            <span>
              <MapIcon className="i s" aria-hidden /> Datos de OpenStreetMap
            </span>
            <span>
              <CloudSun className="i s" aria-hidden /> El tiempo de Open-Meteo
            </span>
            <span>
              <ShieldCheck className="i s" aria-hidden /> Gratis y sin anuncios en la web
            </span>
          </div>
        </div>
      </div>

      <section className="sec">
        <div className="wrap">
          <div className="head">
            <div>
              <span className="kicker">
                <Sparkles className="i s" aria-hidden /> Selección Rumio
              </span>
              <h2 style={{ marginTop: 8 }}>Rutas destacadas</h2>
              <p className="muted">Las favoritas de Andalucía, con guía completa y fotos.</p>
            </div>
            <Link className="link hide-m" href="/rutas">
              {total > 0 ? `Ver las ${total} rutas` : "Ver todas las rutas"} <ArrowRight className="i s" aria-hidden />
            </Link>
          </div>
          <div className="grid4">
            {cards.map((m) => (
              <RouteCard key={m.id} m={m} />
            ))}
          </div>
        </div>
      </section>

      <section className="sec tight" style={{ paddingTop: 0 }}>
        <div className="wrap">
          <div className="head">
            <div>
              <h2>¿Qué te apetece hoy?</h2>
              <p className="muted">Rutas elegidas según lo que buscas.</p>
            </div>
          </div>
          <div className="cats2">
            {CATS.map((c, i) => (
              <Link key={c.title} className="cat2" href={c.href}>
                <Pic photo={catPhotos[i]} fallback={details.get(c.route)?.thumbnail} alt="" />
                <div>
                  <b>{c.title}</b>
                  <span>{c.sub}</span>
                </div>
                <ArrowRight className="i" aria-hidden />
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className="sec tight" id="provincias">
        <div className="wrap">
          <div className="head">
            <div>
              <h2>Explora por provincia</h2>
              <p className="muted">Encuentra las mejores rutas de cada zona.</p>
            </div>
          </div>
          <ProvinceTiles counts={counts} photos={provPhotos} />
        </div>
      </section>

      <AppPromo map={appMap} />

      <section className="sec tight" style={{ paddingTop: 0 }}>
        <div className="wrap">
          <div className={`final${final ? "" : " nopic"}`}>
            <Pic photo={final} alt="" />
            <div>
              <h2>¿Ya sabes dónde vas este finde?</h2>
              <p>Busca tu ruta y llévatela en el móvil. Gratis.</p>
            </div>
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
              <Link className="btn btn-w" href="/rutas">
                <Search className="i s" aria-hidden /> Buscar rutas
              </Link>
              <Link className="btn btn-glass only-m no-ios" href="/app#instalar">
                <Download className="i s" aria-hidden /> Instalar para Android
              </Link>
              <SendToPhone className="btn btn-glass only-d" title="La app de Rumio" url={`${SITE}/app`} label="Enviar la app a mi móvil" />
              <Link className="btn btn-glass ios-twin" href="/app#iphone">
                <Mail className="i s" aria-hidden /> App para iPhone
              </Link>
            </div>
          </div>
        </div>
      </section>
    </Showcase>
  );
}

export function Phone({ map }: { map: string | null }) {
  return (
    <>
      <div className="phone" aria-hidden>
        <div className="screen">
          <div className="notch" />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {map && <img className="mapimg" src={map} alt="" style={{ objectPosition: "42% 50%" }} />}
          <div className="chip">
            <div className="arr">
              <ArrowUpRight className="i" />
            </div>
            <div>
              <b>Derecha en 120 m</b>
              <span>Puente sobre el Majaceite</span>
            </div>
          </div>
          <div className="npanel">
            <div className="grab" />
            <div className="left">
              2,3 km <small>por recorrer · llegada 13:40</small>
            </div>
            <div className="strip">
              <div>
                <b>1:12</b>
                <span>Tiempo</span>
              </div>
              <div>
                <b>2,8 km</b>
                <span>Hecho</span>
              </div>
              <div>
                <b>4.120</b>
                <span>Pasos</span>
              </div>
              <div>
                <b>13:40</b>
                <span>Llegada</span>
              </div>
            </div>
            <div className="pbtn">
              <div>Foto</div>
              <div>Volver</div>
              <div className="end">Terminar</div>
            </div>
          </div>
        </div>
      </div>
      <span className="illus">Pantalla de la app (ilustrativa)</span>
    </>
  );
}

export function AppPromo({ map }: { map: string | null }) {
  return (
    <section className="sec" id="app">
      <div className="wrap">
        <div className="app">
          <div>
            <span className="kicker" style={{ color: "#d8cbbb" }}>
              <Smartphone className="i s" aria-hidden /> La app de Rumio
            </span>
            <h2 style={{ marginTop: 12 }}>
              En la web la eliges.
              <br />
              Con la app la haces.
            </h2>
            <p className="lead">
              <span className="only-m-i">Pulsa «Abrir en la app» en cualquier ficha</span>
              <span className="only-d-i">Pulsa «Enviar al móvil» en cualquier ficha</span> y la ruta se abre en tu móvil, lista para
              seguirla sin conexión.
            </p>
            <div className="feats">
              {FEATS.map((f) => (
                <div key={f.t} className="feat">
                  <div className="ic">
                    <f.icon className="i" aria-hidden />
                  </div>
                  <div>
                    <b>{f.t}</b>
                    <span>{f.s}</span>
                  </div>
                </div>
              ))}
            </div>
            <div className="dl">
              <div>
                <Link className="btn btn-p only-m no-ios" href="/app#instalar">
                  <Download className="i s" aria-hidden /> Instalar Rumio para Android
                </Link>
                <Link className="btn btn-o ios-twin" href="/app#iphone">
                  <Mail className="i s" aria-hidden /> ¿Tienes iPhone?
                </Link>
                <SendToPhone className="btn btn-p only-d" title="La app de Rumio" url={`${SITE}/app`} label="Enviar el enlace a mi móvil" />
                <p className="apknote">
                  Gratis · {APP.sizeMb} MB · v{APP.version} · Aún no está en Google Play: Android te pedirá permiso una vez.{" "}
                  <Link href="/app#seguridad">Por qué es seguro</Link>
                </p>
              </div>
              <div className="qrbox">
                <Qr url={`${SITE}/app`} px={78} />
                <span style={{ minWidth: 110 }}>Escanea para abrirla en Android</span>
              </div>
            </div>
          </div>
          <div className="phonecol">
            <div className="glow" />
            <Phone map={map} />
            <div className="toast" style={{ left: 6, top: 150 }}>
              <div className="ic">
                <Droplets className="i s" aria-hidden />
              </div>
              <div>
                <b>Fuente en 400 m</b>Buen sitio para los perros
              </div>
            </div>
            <div className="toast" style={{ right: 6, top: 300 }}>
              <div className="ic">
                <WifiOff className="i s" aria-hidden />
              </div>
              <div>
                <b>Sin cobertura</b>Ruta guardada en el móvil
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
