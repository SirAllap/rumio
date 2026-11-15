import { classifyKind } from "./activityStats";
import { haversine } from "./gpx";

/** What a GPX file holds, read on the phone before uploading it. */
export interface GpxSummary {
  points: number;
  distanceKm: number;
  /** Climb (m) with a 3 m noise filter; 0 when the file has no altitude. */
  gainM: number;
  hasElevation: boolean;
  hasTime: boolean;
  /** Named points of interest (<wpt>). */
  waypoints: number;
  kind: "" | "loop" | "out_and_back" | "point_to_point";
  /** Up to 40 normalised heights (0..1) for a mini profile. */
  profile: number[];
  minEle: number | null;
  maxEle: number | null;
}

const NUM = "(-?\\d+(?:\\.\\d+)?)";

/** Parse the track (or route) points of a GPX string. Never throws. */
export function summarizeGpx(xml: string): GpxSummary {
  const pts: { latitude: number; longitude: number; ele: number | null }[] = [];
  let hasTime = false;
  const tag = /<(trkpt|rtept)\b([^>]*?)(\/>|>([\s\S]*?)<\/\1>)/gi;
  let m: RegExpExecArray | null;
  let usedTrk = false;
  while ((m = tag.exec(xml))) {
    if (m[1].toLowerCase() === "trkpt") {
      // Tracks win over routes, like the server: drop route points seen first.
      if (!usedTrk) pts.length = 0;
      usedTrk = true;
    } else if (usedTrk) continue;
    const attrs = m[2];
    const lat = attrs.match(new RegExp(`lat\\s*=\\s*["']${NUM}["']`));
    const lon = attrs.match(new RegExp(`lon\\s*=\\s*["']${NUM}["']`));
    if (!lat || !lon) continue;
    const body = m[4] ?? "";
    const ele = body.match(new RegExp(`<ele>\\s*${NUM}\\s*</ele>`));
    if (/<time>/.test(body)) hasTime = true;
    pts.push({ latitude: Number(lat[1]), longitude: Number(lon[1]), ele: ele ? Number(ele[1]) : null });
  }
  const waypoints = (xml.match(/<wpt\b/gi) ?? []).length;

  let dist = 0;
  for (let i = 1; i < pts.length; i++) dist += haversine(pts[i - 1], pts[i]);
  const eles = pts.map((p) => p.ele).filter((e): e is number => e != null);
  let gain = 0;
  if (eles.length > 1) {
    let ref = eles[0];
    for (const e of eles) {
      if (e - ref >= 3) {
        gain += e - ref;
        ref = e;
      } else if (e < ref) ref = e;
    }
  }
  let minEle: number | null = null;
  let maxEle: number | null = null;
  for (const e of eles) {
    if (minEle == null || e < minEle) minEle = e;
    if (maxEle == null || e > maxEle) maxEle = e;
  }
  const profile: number[] = [];
  if (eles.length > 1 && minEle != null && maxEle != null) {
    const span = maxEle - minEle || 1;
    const n = Math.min(40, eles.length);
    for (let i = 0; i < n; i++) {
      profile.push((eles[Math.floor((i * (eles.length - 1)) / Math.max(1, n - 1))] - minEle) / span);
    }
  }
  return {
    points: pts.length,
    distanceKm: dist / 1000,
    gainM: Math.round(gain),
    hasElevation: eles.length > 1,
    hasTime,
    waypoints,
    kind: pts.length >= 3 ? classifyKind(pts) : "",
    profile,
    minEle,
    maxEle,
  };
}
