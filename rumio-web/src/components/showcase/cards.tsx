import Link from "next/link";
import { Dog, Droplets, Signpost, Ticket, Trees } from "lucide-react";

import type { CardModel, TagIcon } from "@/lib/showcase/model";

import { FavButton } from "./client";
import { Pic } from "./chrome";

const TAG_ICON: Record<TagIcon, typeof Dog> = {
  dog: Dog,
  droplets: Droplets,
  trees: Trees,
  ticket: Ticket,
  signpost: Signpost,
};

function Diff({ m }: { m: CardModel }) {
  return (
    <span className={`diff${m.unrated ? " un" : ""}`} style={{ "--c": m.diffColor } as React.CSSProperties}>
      {m.diffLabel}
    </span>
  );
}

function Trace({ m }: { m: CardModel }) {
  if (!m.trace) return null;
  return (
    <span className="trace" aria-hidden>
      <svg viewBox="-4 -4 108 88">
        <polyline points={m.trace.points} fill="none" stroke="#fff" strokeWidth={3.84} strokeLinejoin="round" strokeLinecap="round" />
        <circle cx={m.trace.start[0]} cy={m.trace.start[1]} r={5} fill="#bf4e2a" stroke="#fff" strokeWidth={2} />
      </svg>
    </span>
  );
}

export function RouteCard({ m }: { m: CardModel }) {
  const describedBy = `m${m.id}${m.dogBadge ? ` d${m.id}` : ""}`;
  return (
    <article className="card">
      <div className="ph">
        <Pic photo={m.photo} fallback={m.thumb} alt={m.photo ? m.photo.caption : `Mapa de la ruta ${m.title}`} />
        {m.badge && (
          <span className="badge">
            <Ticket className="i s" aria-hidden /> {m.badge}
          </span>
        )}
        <FavButton id={m.id} title={m.title} />
        {m.dogBadge && (
          <span className="dogb" id={`d${m.id}`}>
            <Dog className="i s" aria-hidden /> {m.dogBadge}
          </span>
        )}
        {m.photo && <Trace m={m} />}
      </div>
      <div>
        <div className="t">
          <Link className="stretch" aria-describedby={describedBy} href={m.href}>
            {m.title}
          </Link>
        </div>
        <div className="where">{m.where}</div>
      </div>
      <div className="meta" id={`m${m.id}`}>
        <Diff m={m} />
        <span>{m.dist}</span>
        <span>{m.time}</span>
      </div>
    </article>
  );
}

export function RouteRow({ m, n }: { m: CardModel; n: number }) {
  const dogTag = m.tags.find((t) => t.icon === "dog");
  const describedBy = `m${m.id}${dogTag ? ` d${m.id}` : ""}`;
  return (
    <article className="row">
      <div className="ph">
        <Pic photo={m.photo} fallback={m.thumb} alt={m.photo ? m.photo.caption : `Mapa de la ruta ${m.title}`} />
        <span className="num">{n}</span>
        <FavButton id={m.id} title={m.title} />
      </div>
      <div className="body">
        <div>
          <div className="t">
            <Link className="stretch" aria-describedby={describedBy} href={m.href}>
              {m.title}
            </Link>
          </div>
          <div className="where">{[m.where, m.unrated ? "" : m.kind].filter(Boolean).join(" · ")}</div>
        </div>
        <div className="meta" id={`m${m.id}`}>
          <Diff m={m} />
          <span>{m.dist}</span>
          {m.up > 0 && <span>+{m.up} m</span>}
          <span>{m.time}</span>
        </div>
        {m.blurb && <p className="d">{m.blurb}</p>}
        <div className="tags">
          {m.tags.map((t) => {
            const Icon = TAG_ICON[t.icon];
            return (
              <span key={t.label} className={`tg${t.strong ? " b" : ""}`} id={t.icon === "dog" ? `d${m.id}` : undefined}>
                <Icon className="i" aria-hidden /> {t.label}
              </span>
            );
          })}
        </div>
      </div>
    </article>
  );
}
