import Link from "next/link";
import QRCode from "qrcode";
import { Mail, Smartphone } from "lucide-react";

import { APP, PROVINCES } from "@/lib/showcase/editorial";
import type { Photo } from "@/lib/showcase/photos";
import { LEGAL } from "@/lib/legal";

import { DeviceClass } from "./client";

export const SITE = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://rumio-blush.vercel.app").replace(/\/$/, "");

/** Intent link: opens the route in the Android app, or the install page if it isn't installed. */
export function appLink(routeId?: number): string {
  const path = routeId ? `route/${routeId}` : "";
  const fallback = `${SITE}/app${routeId ? `?ruta=${routeId}` : ""}#instalar`;
  return `intent://${path}#Intent;scheme=rumiomobile;package=com.rumio.mobile;S.browser_fallback_url=${encodeURIComponent(fallback)};end`;
}

export function Header({ over = false, active = "", route = false }: { over?: boolean; active?: string; route?: boolean }) {
  return (
    <header className={`nav${over ? " over" : ""}`}>
      <div className="wrap navin">
        <Link className="brand" href="/">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icon.png" alt="" width={30} height={30} />
          Rumio
        </Link>
        <nav className="links" aria-label="Principal">
          <Link className={active === "rutas" ? "on" : ""} href="/rutas">
            Rutas
          </Link>
          <Link href="/challenges">Retos</Link>
          <Link className={active === "app" ? "on" : ""} href="/app">
            La app
          </Link>
        </nav>
        <div className="nright">
          <Link className="ghost" href="/login">
            Entrar
          </Link>
          <Link className={`btn ${route ? "btn-o" : "btn-p"} btn-sm no-ios`} href="/app">
            <Smartphone className="i s" aria-hidden /> Descargar app
          </Link>
          <Link className="btn btn-o btn-sm ios-nav" href="/app#iphone">
            <Mail className="i s" aria-hidden /> App para iPhone
          </Link>
        </div>
      </div>
    </header>
  );
}

export function Footer() {
  const half = Math.ceil(PROVINCES.length / 2);
  return (
    <footer className="foot">
      <div className="wrap">
        <div className="fcols">
          <div>
            <Link className="brand" href="/">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/icon.png" alt="" width={30} height={30} />
              Rumio
            </Link>
            <p style={{ marginTop: 12, maxWidth: 280, lineHeight: 1.55 }}>
              Rutas de senderismo en Andalucía con guía, información para perros y navegación sin cobertura.
            </p>
          </div>
          <div>
            <b>Rutas</b>
            {PROVINCES.slice(0, half).map((p) => (
              <Link key={p.key} href={`/rutas/${p.key}`}>
                {p.name}
              </Link>
            ))}
          </div>
          <div>
            <b aria-hidden>&nbsp;</b>
            {PROVINCES.slice(half).map((p) => (
              <Link key={p.key} href={`/rutas/${p.key}`}>
                {p.name}
              </Link>
            ))}
          </div>
          <div>
            <b>Rumio</b>
            <Link href="/app">La app</Link>
            <Link href="/challenges">Retos</Link>
            <Link href="/login">Entrar</Link>
            <a href={APP.repoUrl} rel="noopener">
              GitHub
            </a>
          </div>
          <div>
            <b>Legal</b>
            <Link href="/privacy">Privacidad</Link>
            <Link href="/terms">Términos</Link>
            <a href={`mailto:${LEGAL.supportEmail}`}>Contacto</a>
          </div>
        </div>
        <div className="fbot">
          <span>© {new Date().getFullYear()} Rumio · Hecho en Andalucía</span>
          <span>Mapas © colaboradores de OpenStreetMap · Desniveles de Terrain Tiles (EU-DEM, SRTM) · Fotos de Google Maps, cada una con su autor</span>
        </div>
      </div>
    </footer>
  );
}

/** Page wrapper: scoped design system, Spanish content, skip link and platform detection. */
export function Showcase({ children, header, plain = false }: { children: React.ReactNode; header: React.ReactNode; plain?: boolean }) {
  return (
    <div className="sc" lang="es">
      <a className="skip" href="#contenido">
        Saltar al contenido
      </a>
      <DeviceClass />
      {header}
      <div id="contenido">{children}</div>
      {!plain && <Footer />}
    </div>
  );
}

export async function Qr({ url, px = 84 }: { url: string; px?: number }) {
  const svg = await QRCode.toString(url, { type: "svg", margin: 0, errorCorrectionLevel: "M", color: { dark: "#111111", light: "#ffffff" } });
  return (
    <span
      className="qrsvg"
      role="img"
      aria-label="Código QR con el enlace"
      style={{ width: px, height: px, display: "inline-block", background: "#fff", padding: 4, borderRadius: 6 }}
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}

/** A Google Maps photo with its author, or the route's map as a fallback. */
export function Pic({
  photo,
  fallback,
  alt,
  className,
  style,
}: {
  photo: Photo | null;
  fallback?: string | null;
  alt?: string;
  className?: string;
  style?: React.CSSProperties;
}) {
  const src = photo?.src ?? fallback;
  if (!src) return null;
  return (
    // Remote, per-request URLs (Places redirect or the API's map image): plain img on purpose.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={alt ?? (photo ? photo.caption : "Mapa de la ruta")}
      className={photo ? className : [className, "mapph"].filter(Boolean).join(" ")}
      style={style}
      loading="lazy"
      decoding="async"
    />
  );
}

export function Credit({ photo, prefix = "Foto" }: { photo: Photo | null; prefix?: string }) {
  if (!photo) return null;
  return (
    <>
      {prefix}:{" "}
      {photo.authorUri ? (
        <a href={photo.authorUri} rel="noopener nofollow" target="_blank">
          {photo.author}
        </a>
      ) : (
        photo.author
      )}{" "}
      · Google Maps
    </>
  );
}
