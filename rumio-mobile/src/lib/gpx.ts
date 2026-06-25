export interface TrackPoint {
  latitude: number;
  longitude: number;
  altitude?: number | null;
  timestamp?: number | null; // ms since epoch
}

/** Build a GPX 1.1 XML document from recorded track points. */
export function buildGpx(points: TrackPoint[], name = "Rumio recording"): string {
  const trkpts = points
    .map((p) => {
      const ele =
        p.altitude != null ? `<ele>${p.altitude.toFixed(1)}</ele>` : "";
      const time =
        p.timestamp != null
          ? `<time>${new Date(p.timestamp).toISOString()}</time>`
          : "";
      return `      <trkpt lat="${p.latitude}" lon="${p.longitude}">${ele}${time}</trkpt>`;
    })
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Rumio" xmlns="http://www.topografix.com/GPX/1/1">
  <trk>
    <name>${escapeXml(name)}</name>
    <trkseg>
${trkpts}
    </trkseg>
  </trk>
</gpx>`;
}

function escapeXml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Haversine distance in metres between two coordinates. */
export function haversine(
  a: { latitude: number; longitude: number },
  b: { latitude: number; longitude: number }
): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.latitude - a.latitude);
  const dLng = toRad(b.longitude - a.longitude);
  const lat1 = toRad(a.latitude);
  const lat2 = toRad(b.latitude);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
