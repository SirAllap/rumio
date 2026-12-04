import { beforeEach, describe, expect, it, vi } from "vitest";

import { setLanguage } from "./i18n";

vi.stubEnv("EXPO_PUBLIC_GOOGLE_PLACES_API_KEY", "k1");

const { fromGoogle, GOOGLE_MAX, parseGooglePlace, photoCount, photoCredit, poiPhotos, googleMediaUrl } = await import("./poiPhotos");
import type { Waypoint, WaypointPhoto } from "./types";

beforeEach(() => setLanguage("es"));

const wp = (over: Partial<Waypoint> = {}): Waypoint => ({
  id: 1,
  name: "Cascada",
  description: "",
  point: { type: "Point", coordinates: [-6.2, 37.6] },
  photo: null,
  ...over,
});
const ph = (source: WaypointPhoto["source"], url: string, author = ""): WaypointPhoto => ({
  source,
  url,
  thumb: url,
  author,
  license: source === "commons" ? "CC BY-SA 4.0" : "",
  page: "",
});

describe("poiPhotos", () => {
  it("orders walkers', owner's, free, then Google photos, without repeats", () => {
    const w = wp({ photo: "own.jpg", photos: [ph("commons", "c.jpg"), ph("rumio", "r.jpg"), ph("commons", "c.jpg")] });
    const out = poiPhotos(w, [ph("google", "g.jpg")]);
    expect(out.map((p) => p.url)).toEqual(["r.jpg", "own.jpg", "c.jpg", "g.jpg"]);
  });

  it("copes with old servers and offline copies without photos", () => {
    expect(poiPhotos(wp())).toEqual([]);
    expect(poiPhotos(wp({ photos: undefined }), undefined)).toEqual([]);
  });
});

describe("fromGoogle", () => {
  it("builds credited media URLs and caps how many", () => {
    const many = Array.from({ length: 10 }, (_, i) => ({
      name: `places/P/photos/${i}`,
      authorAttributions: [{ displayName: `Autor ${i}`, uri: `https://maps.google.com/c/${i}` }],
    }));
    const out = fromGoogle(many);
    expect(out).toHaveLength(GOOGLE_MAX);
    expect(out[0]).toMatchObject({ source: "google", author: "Autor 0", page: "https://maps.google.com/c/0" });
    expect(out[0].thumb).toBe(googleMediaUrl("places/P/photos/0", 400));
    expect(out[0].url).toContain("maxWidthPx=1600");
    expect(out[0].url).toContain("key=k1");
    expect(fromGoogle(undefined)).toEqual([]);
  });
});

describe("photoCredit", () => {
  it("credits each source as its licence or terms ask", () => {
    expect(photoCredit({ ...ph("commons", "x", "Anthiro 57") })).toBe("Foto: Anthiro 57 · CC BY-SA 4.0 · Wikimedia Commons");
    expect(photoCredit(ph("google", "x", "M José Padilla"))).toBe("Foto: M José Padilla · Google Maps");
    expect(photoCredit(ph("google", "x"))).toBe("Google Maps");
    expect(photoCredit(ph("rumio", "x", "david2"))).toBe("de @david2");
    expect(photoCredit(ph("rumio", "x"))).toBe("Foto de la ruta");
  });

  it("counts photos", () => {
    expect(photoCount(1)).toBe("1 foto");
    expect(photoCount(5)).toBe("5 fotos");
  });
});

describe("parseGooglePlace", () => {
  it("reads what Google says about a place tapped on the map", () => {
    const p = parseGooglePlace("PID", "Cascada Honda", {
      displayName: { text: "Cascada Honda Benamahoma" },
      primaryTypeDisplayName: { text: "Atracción turística" },
      rating: 4.64,
      userRatingCount: 212,
      editorialSummary: { text: "Salto de agua junto al sendero." },
      googleMapsUri: "https://maps.google.com/?cid=1",
      photos: [{ name: "places/PID/photos/a" }],
    });
    expect(p.name).toBe("Cascada Honda Benamahoma");
    expect(p.kind).toBe("Atracción turística");
    expect(p.rating).toBe(4.64);
    expect(p.ratings).toBe(212);
    expect(p.mapsUrl).toBe("https://maps.google.com/?cid=1");
    expect(p.photos).toHaveLength(1);
    expect(p.photos[0].source).toBe("google");
  });

  it("falls back to the map's name and a Maps link when Google can't answer", () => {
    const p = parseGooglePlace("PID 1", "Cascada Honda", null);
    expect(p.name).toBe("Cascada Honda");
    expect(p.rating).toBeNull();
    expect(p.photos).toEqual([]);
    expect(p.mapsUrl).toContain("query_place_id=PID%201");
    expect(p.mapsUrl).toContain("query=Cascada%20Honda");
  });
});
