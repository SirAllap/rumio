/** Slippy-map tile maths (Web Mercator), shared by the offline-map downloader. */
export function lonToTileX(lon: number, z: number): number {
  return Math.floor(((lon + 180) / 360) * 2 ** z);
}

export function latToTileY(lat: number, z: number): number {
  const r = (lat * Math.PI) / 180;
  return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z);
}

/** Every tile covering a bbox (with a margin in metres) for zooms zMin..zMax. */
export function tilesForTrack(
  points: { latitude: number; longitude: number }[],
  zMin: number,
  zMax: number,
  marginM = 600,
): { z: number; x: number; y: number }[] {
  if (points.length === 0) return [];
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLon = Infinity;
  let maxLon = -Infinity;
  for (const p of points) {
    minLat = Math.min(minLat, p.latitude);
    maxLat = Math.max(maxLat, p.latitude);
    minLon = Math.min(minLon, p.longitude);
    maxLon = Math.max(maxLon, p.longitude);
  }
  const dLat = marginM / 111320;
  const dLon = marginM / (111320 * Math.cos((((minLat + maxLat) / 2) * Math.PI) / 180));
  minLat -= dLat;
  maxLat += dLat;
  minLon -= dLon;
  maxLon += dLon;
  const out: { z: number; x: number; y: number }[] = [];
  for (let z = zMin; z <= zMax; z++) {
    const x0 = lonToTileX(minLon, z);
    const x1 = lonToTileX(maxLon, z);
    const y0 = latToTileY(maxLat, z);
    const y1 = latToTileY(minLat, z);
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) out.push({ z, x, y });
  }
  return out;
}
