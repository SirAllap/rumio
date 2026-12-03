/**
 * Live check of the Overpass query against real routes (only with OSM_LIVE=1;
 * run by .github/workflows/osm-live-check.yml). Prints what the app would show
 * for the dogs on: Río Borosa (Cazorla), a pine-wood route and a route with a
 * cattle grid, found on the map by the test itself.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("expo-file-system", () => ({
  Paths: { document: { uri: "file:///doc" } },
  File: class {
    exists = false;
    create() {}
    write() {}
    textSync() {
      return "";
    }
    async text() {
      return "";
    }
    delete() {}
  },
}));

import { dogNote, dogSummary } from "./dogsOnRoute";
import type { LatLng } from "./gpx";
import { overpassQuery, parseOverpass } from "./trailPois";

const OVERPASS = ["https://overpass-api.de/api/interpreter", "https://overpass.private.coffee/api/interpreter"];
const UA = { "User-Agent": "rumio-ci-osm-check" };

async function overpass(q: string): Promise<{ elements?: any[] }> {
  let last: unknown;
  for (const url of OVERPASS) {
    try {
      const r = await fetch(url, { method: "POST", headers: { ...UA, "Content-Type": "application/x-www-form-urlencoded" }, body: `data=${encodeURIComponent(q)}` });
      if (!r.ok) throw new Error(`${url} ${r.status}`);
      return await r.json();
    } catch (e) {
      last = e;
    }
  }
  throw last;
}

/** A relation's ways chained into one track (greedy, flipping ways as needed). */
async function relationTrack(id: number): Promise<LatLng[]> {
  const r = await fetch(`https://api.openstreetmap.org/api/0.6/relation/${id}/full.json`, { headers: UA });
  const j = (await r.json()) as { elements: any[] };
  const nodes = new Map<number, LatLng>();
  for (const e of j.elements) if (e.type === "node") nodes.set(e.id, { latitude: e.lat, longitude: e.lon });
  const ways = new Map<number, number[]>();
  for (const e of j.elements) if (e.type === "way") ways.set(e.id, e.nodes);
  const rel = j.elements.find((e) => e.type === "relation" && e.id === id);
  const order: number[][] = rel.members.filter((m: any) => m.type === "way" && ways.has(m.ref)).map((m: any) => ways.get(m.ref)!);
  if (!order.length) return [];
  const used = new Set<number>([0]);
  let chain = [...order[0]];
  while (used.size < order.length) {
    const end = chain[chain.length - 1];
    let next = -1;
    let flip = false;
    for (let i = 0; i < order.length && next < 0; i++) {
      if (used.has(i)) continue;
      if (order[i][0] === end) next = i;
      else if (order[i][order[i].length - 1] === end) {
        next = i;
        flip = true;
      }
    }
    if (next < 0) {
      // First way may be backwards: try flipping the chain once.
      const start = chain[0];
      const i = order.findIndex((w, k) => !used.has(k) && (w[0] === start || w[w.length - 1] === start));
      if (i >= 0 && used.size === 1) {
        chain = chain.reverse();
        continue;
      }
      break;
    }
    used.add(next);
    const w = flip ? [...order[next]].reverse() : order[next];
    chain.push(...w.slice(1));
  }
  return chain.map((n) => nodes.get(n)!).filter(Boolean);
}

async function report(label: string, id: number) {
  const track = await relationTrack(id);
  expect(track.length).toBeGreaterThan(10);
  const t0 = Date.now();
  const json = await overpass(overpassQuery(track));
  const ms = Date.now() - t0;
  const info = { ...parseOverpass(json, track), fetchedAt: 0 };
  let km = 0;
  for (let i = 1; i < track.length; i++) {
    const a = track[i - 1];
    const b = track[i];
    const dx = (b.longitude - a.longitude) * Math.cos((a.latitude * Math.PI) / 180) * 111.32;
    const dy = (b.latitude - a.latitude) * 110.57;
    km += Math.hypot(dx, dy);
  }
  const d = dogSummary(info, km);
  console.log(
    `\n===== ${label} (relation ${id}) — ${km.toFixed(1)} km, ${track.length} pts, Overpass ${ms} ms, ${json.elements?.length} elements\n` +
      JSON.stringify(
        {
          area: d.area,
          terrain: d.terrain,
          water: d.water,
          spots: d.spots.map((s) => `${s.kind} ${(s.fromM / 1000).toFixed(2)}–${(s.toM / 1000).toFixed(2)} km${s.name ? ` (${s.name})` : ""}`),
          rules: d.rules,
          pois: info.pois.map((p) => `${p.kind} km ${(p.alongM / 1000).toFixed(1)} off ${p.offM} m${p.name ? ` ${p.name}` : ""}`),
          note: dogNote(d, false),
        },
        null,
        2,
      ),
  );
  return { d, info };
}

async function findRoute(q: string): Promise<{ id: number; name: string } | null> {
  const j = await overpass(q);
  const rel = (j.elements ?? []).find((e) => e.type === "relation");
  return rel ? { id: rel.id, name: rel.tags?.name ?? "?" } : null;
}

describe.skipIf(!process.env.OSM_LIVE)("Overpass live (real routes)", () => {
  it("Río Borosa: water, river, protected area", async () => {
    const { d, info } = await report("Sendero del Río Borosa", 17630223);
    expect(info.pois.filter((p) => p.kind === "water").length).toBeGreaterThan(0);
    expect(d.area?.name).toMatch(/Cazorla/);
  }, 120_000);

  it("a pine-wood route", async () => {
    const r = await findRoute(
      `[out:json][timeout:60];rel[route=hiking][name~"pinar",i](36.0,-7.5,38.8,-1.6);out ids tags 3;`,
    );
    console.log("pine route found:", r);
    expect(r).not.toBeNull();
    const { d } = await report(r!.name, r!.id);
    console.log("pine detected:", d.terrain.pine, "wood:", d.terrain.wood);
  }, 180_000);

  it("diagnostics: time of each block, and areas the pine route is inside", async () => {
    const track = await relationTrack(11980548);
    const q = overpassQuery(track);
    const blocks = q.split(/\n(?=\()/);
    const head = "[out:json][timeout:60];";
    for (const [i, b] of blocks.entries()) {
      if (i === 0) continue;
      const t0 = Date.now();
      const j = await overpass(head + "\n" + b.replace(/is_in[\s\S]*$/, "")).catch((e) => ({ elements: [], err: String(e) }));
      console.log(`block ${i}: ${Date.now() - t0} ms, ${j.elements?.length} elements`, (j as any).err ?? "");
    }
    for (const k of [0, 0.25, 0.5, 0.75, 1]) {
      const p = track[Math.min(track.length - 1, Math.floor(k * track.length))];
      const j = await overpass(`[out:json][timeout:30];is_in(${p.latitude},${p.longitude})->.a;area.a;out tags;`);
      console.log(`is_in @${k}:`, JSON.stringify((j.elements ?? []).map((e) => e.tags).filter((t) => t && !t.admin_level)));
    }
  }, 300_000);

  it("a route with a cattle grid", async () => {
    const r = await findRoute(
      `[out:json][timeout:90];rel[route=hiking][network~"^(lwn|rwn)$"](36.5,-5.8,37.0,-5.1)->.r;way(r.r)->.w;node(w.w)[barrier=cattle_grid]->.c;way(bn.c)->.cw;rel(bw.cw)[route=hiking][network~"^(lwn|rwn)$"];out ids tags 3;`,
    );
    console.log("cattle-grid route found:", r);
    expect(r).not.toBeNull();
    const { d } = await report(r!.name, r!.id);
    expect(d.spots.some((s) => s.kind === "cattleGrid")).toBe(true);
  }, 180_000);
});
