"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Copy, Download, Heart, LocateFixed, Mail, MapPin, MessageCircle, Send, Share2, X } from "lucide-react";

import { useLoginGate } from "@/components/auth/LoginGate";
import { gpxDownloadUrl, saveRoute } from "@/lib/api";

/**
 * Tags <html> with the visitor's platform so the showcase can show the right
 * call to action (Android install, iPhone waitlist, desktop "send to phone").
 * Done in an effect because the CSP forbids inline scripts; the CSS falls back
 * to screen width until it runs.
 */
export function DeviceClass() {
  useEffect(() => {
    const c = document.documentElement.classList;
    const u = navigator.userAgent;
    const ios = /iPhone|iPad|iPod/.test(u) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    const cls = ios
      ? "is-ios"
      : /Android/.test(u)
        ? "is-android"
        : /Windows|Macintosh|CrOS|Linux x86_64/.test(u) && !navigator.maxTouchPoints
          ? "is-desk"
          : "";
    if (cls) c.add(cls);
    return () => {
      if (cls) c.remove(cls);
    };
  }, []);
  return null;
}

function useGate() {
  return useLoginGate().requireAuth;
}

/** Heart on route cards: saves the route to the visitor's account. */
export function FavButton({ id, title }: { id: number; title: string }) {
  const requireAuth = useGate();
  const [saved, setSaved] = useState(false);
  async function onClick() {
    if (!(await requireAuth("Crea una cuenta gratis para guardar rutas y llevarlas en el móvil."))) return;
    try {
      await saveRoute(id);
      setSaved(true);
    } catch {
      /* already saved or offline: keep the heart as it was */
    }
  }
  return (
    <button type="button" className="fav" aria-label={`Guardar ${title}`} aria-pressed={saved} onClick={onClick}>
      <Heart className="i s" aria-hidden fill={saved ? "currentColor" : "none"} />
    </button>
  );
}

export function SaveButton({ id, className, label = "Guardar" }: { id: number; className?: string; label?: string }) {
  const requireAuth = useGate();
  const [saved, setSaved] = useState(false);
  async function onClick() {
    if (!(await requireAuth("Crea una cuenta gratis para guardar rutas y llevarlas en el móvil."))) return;
    try {
      await saveRoute(id);
      setSaved(true);
    } catch {
      /* ignore */
    }
  }
  return (
    <button type="button" className={className} onClick={onClick} aria-pressed={saved}>
      <Heart className={className?.includes("btn") ? "i s" : "i"} aria-hidden fill={saved ? "currentColor" : "none"} />{" "}
      {saved ? "Guardada" : label}
    </button>
  );
}

export function ShareAction({ title, className }: { title: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  async function onClick() {
    const url = window.location.href.split("#")[0];
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title, url });
        return;
      } catch {
        /* cancelled: fall back to copying */
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard blocked */
    }
  }
  const Icon = copied ? Check : Share2;
  return (
    <button type="button" className={className} onClick={onClick}>
      <Icon className={className?.includes("btn") ? "i s" : "i"} aria-hidden /> {copied ? "Enlace copiado" : "Compartir"}
    </button>
  );
}

/** GPX download for signed-in visitors (the account is free). */
export function GpxButton({ id, className, children }: { id: number; className?: string; children?: React.ReactNode }) {
  const requireAuth = useGate();
  async function onClick() {
    if (!(await requireAuth("Crea una cuenta gratis para descargar el GPX de la ruta."))) return;
    window.location.href = gpxDownloadUrl(id);
  }
  return (
    <button type="button" className={className} onClick={onClick}>
      <Download className="i s" aria-hidden /> {children ?? "GPX"}
    </button>
  );
}

export function CopyCoords({ lat, lng }: { lat: number; lng: number }) {
  const [copied, setCopied] = useState(false);
  const text = `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
  return (
    <div className="coords">
      <code>{text.replace("-", "−")}</code>
      <button
        type="button"
        className="btn btn-o btn-sm"
        aria-label="Copiar coordenadas del aparcamiento"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(text);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
          } catch {
            /* clipboard blocked */
          }
        }}
      >
        {copied ? <Check className="i s" aria-hidden /> : <MapPin className="i s" aria-hidden />} {copied ? "Copiado" : "Copiar"}
      </button>
    </div>
  );
}

/**
 * "Send to phone" for desktop visitors: WhatsApp, email or copy the link.
 * No account needed; the link opens the route page, which offers the app.
 */
export function SendToPhone({
  title,
  url,
  className,
  label = "Enviar al móvil",
}: {
  title: string;
  /** Absolute URL to send. */
  url: string;
  className?: string;
  label?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [copied, setCopied] = useState(false);
  const text = `${title} en Rumio: ${url}`;
  return (
    <>
      <button type="button" className={className} data-cta="send" onClick={() => ref.current?.showModal()}>
        <Send className="i s" aria-hidden /> {label}
      </button>
      <dialog ref={ref} className="sendlg" aria-labelledby="sendT">
        <div className="sendhd">
          <b id="sendT">Envíatelo al móvil</b>
          <button type="button" className="sh-x" aria-label="Cerrar" onClick={() => ref.current?.close()}>
            <X className="i" aria-hidden />
          </button>
        </div>
        <p className="muted">Ábrelo en el móvil y pulsa «Abrir en la app». Si aún no la tienes, te explicamos cómo instalarla.</p>
        <div className="sendopts">
          <a className="btn btn-p btn-block" href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer">
            <MessageCircle className="i s" aria-hidden /> Por WhatsApp
          </a>
          <a className="btn btn-o btn-block" href={`mailto:?subject=${encodeURIComponent(title + " · Rumio")}&body=${encodeURIComponent(text)}`}>
            <Mail className="i s" aria-hidden /> Por email
          </a>
          <button
            type="button"
            className="btn btn-o btn-block"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(url);
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
              } catch {
                /* clipboard blocked */
              }
            }}
          >
            {copied ? <Check className="i s" aria-hidden /> : <Copy className="i s" aria-hidden />} {copied ? "Enlace copiado" : "Copiar enlace"}
          </button>
        </div>
      </dialog>
    </>
  );
}

/** "Near me": asks for the location and lists the routes around it. */
export function NearMe({ className }: { className?: string }) {
  const router = useRouter();
  const [state, setState] = useState<"idle" | "busy" | "denied">("idle");
  return (
    <button
      type="button"
      className={className}
      onClick={() => {
        if (!navigator.geolocation) return setState("denied");
        setState("busy");
        navigator.geolocation.getCurrentPosition(
          (p) => {
            router.push(`/rutas?cerca=${p.coords.longitude.toFixed(3)},${p.coords.latitude.toFixed(3)}`);
          },
          () => setState("denied"),
          { timeout: 10000, maximumAge: 600000 },
        );
      }}
    >
      <LocateFixed className="i" aria-hidden />
      <span>{state === "busy" ? "Buscando…" : state === "denied" ? "Sin permiso de ubicación" : "Cerca de mí"}</span>
    </button>
  );
}
