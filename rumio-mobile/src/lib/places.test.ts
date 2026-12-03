import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("expo-file-system", () => ({
  Paths: { document: { uri: "file:///doc" } },
  File: class {
    exists = false;
    create() {}
    write() {}
    async text() {
      return "";
    }
    delete() {}
  },
}));

const fetchMock = vi.fn();

async function load() {
  vi.resetModules();
  vi.stubEnv("EXPO_PUBLIC_GOOGLE_PLACES_API_KEY", "k");
  vi.stubGlobal("fetch", fetchMock);
  return import("./places");
}

const json = (body: unknown) => ({ ok: true, status: 200, json: async () => body, text: async () => "" });
const gp = (id: string, lat: number) => ({
  id,
  displayName: { text: id },
  types: ["bar"],
  location: { latitude: lat, longitude: -3 },
  rating: 4.5,
  userRatingCount: 100,
  priceLevel: "PRICE_LEVEL_MODERATE",
  currentOpeningHours: { periods: [] },
  businessStatus: "OPERATIONAL",
});

beforeEach(() => fetchMock.mockReset());

describe("places", () => {
  it("maps Google fields", async () => {
    const { toPlace, parseSeconds } = await load();
    const p = toPlace({ ...gp("a", 37), outdoorSeating: true, allowsDogs: false, nationalPhoneNumber: "953 1" })!;
    expect(p).toMatchObject({ id: "a", price: 2, terrace: true, dogs: false, phone: "953 1", periods: [] });
    expect(toPlace({ id: "x" })).toBeNull();
    expect(parseSeconds("754s")).toBe(754);
  });

  it("one search = 5 nearby calls + 1 matrix; shared while running and cached after", async () => {
    const m = await load();
    fetchMock.mockImplementation(async (url: string, init: { body: string; headers: Record<string, string> }) => {
      if (!init) return json({});
      expect(init.headers["X-Goog-Api-Key"]).toBe("k");
      if (url.includes("searchNearby")) return json({ places: [gp("near", 37.0001), gp("far", 37.1)] });
      const body = JSON.parse(init.body);
      return json(body.destinations.map((_: unknown, i: number) => ({ originIndex: 0, destinationIndex: i, duration: "900s", distanceMeters: 12000, condition: "ROUTE_EXISTS" })));
    });
    const [a, b] = await Promise.all([m.searchAround(37, -3, 30), m.searchAround(37, -3, 30)]);
    expect(a).toBe(b);
    const urls = fetchMock.mock.calls.map((c) => c[0] as string);
    expect(urls.filter((u) => u.includes("searchNearby"))).toHaveLength(5);
    expect(urls.filter((u) => u.includes("computeRouteMatrix"))).toHaveLength(1);
    // Only the place you'd drive to goes in the matrix.
    const matrixBody = JSON.parse(fetchMock.mock.calls.find((c) => (c[0] as string).includes("Matrix"))![1].body);
    expect(matrixBody.destinations).toHaveLength(1);
    expect(a.driveMin).toEqual({ far: { min: 15, m: 12000 } });
    await m.searchAround(37, -3, 30);
    expect(fetchMock).toHaveBeenCalledTimes(6);
    expect(m.cachedSearch(37, -3, 30)?.places).toHaveLength(2);
  });
});

describe("leaveAt / text search", () => {
  it("asks for the traffic predicted at the departure time and rounds down to 5 min", async () => {
    const { leaveAt } = await load();
    fetchMock
      .mockResolvedValueOnce(json({ routes: [{ duration: "8400s", distanceMeters: 136000 }] })) // now: 140 min
      .mockResolvedValueOnce(json({ routes: [{ duration: "9000s", distanceMeters: 136000 }] })); // then: 150 min
    const start = new Date(Date.now() + 3 * 24 * 3600_000);
    start.setHours(10, 0, 0, 0);
    const r = await leaveAt({ lat: 37.78, lng: -3.78 }, { lat: 37.95, lng: -2.85 }, start);
    const body = JSON.parse(fetchMock.mock.calls[1][1].body);
    expect(body.departureTime).toBeDefined();
    expect(r.predicted).toBe(true);
    expect(r.drive.min).toBe(150);
    // 10:00 − 150 − 10 = 7:20
    expect(r.leave.getHours() * 60 + r.leave.getMinutes()).toBe(7 * 60 + 20);
  });

  it("searches the typical thing by name and falls back to the kind of shop when Google barely knows it", async () => {
    const { searchFor } = await load();
    fetchMock
      .mockResolvedValueOnce(json({ places: [gp("a", 37.91)] }))
      .mockResolvedValueOnce(json({ places: [gp("a", 37.91), gp("b", 37.912), gp("far", 40)] }));
    const r = await searchFor("papajotes en Cazorla", 37.91, -3, 30, "pastelería en Cazorla");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(JSON.parse(fetchMock.mock.calls[1][1].body).textQuery).toBe("pastelería en Cazorla");
    expect(r.places.map((p) => p.id)).toEqual(["a", "b"]); // de-duplicated; the far one dropped
  });
});

describe("vets", () => {
  it("searches the nearest vets and emergencies, ranks open ones first", async () => {
    const { vetsNear, rankVets } = await load();
    const open24 = { periods: [{ open: { day: 0, hour: 0, minute: 0 } }] };
    fetchMock
      .mockResolvedValueOnce(
        json({
          places: [
            { ...gp("Clínica cerca", 37.91), currentOpeningHours: { periods: [] } },
            { ...gp("Veterinario lejos", 38.1), currentOpeningHours: undefined },
          ],
        }),
      )
      .mockResolvedValueOnce(json({ places: [{ ...gp("Urgencias Veterinarias 24h", 37.95), currentOpeningHours: open24 }] }))
      .mockResolvedValueOnce(json([]));
    const r = await vetsNear(37.9, -3);
    const nearBody = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(nearBody.includedTypes).toEqual(["veterinary_care"]);
    expect(nearBody.rankPreference).toBe("DISTANCE");
    expect(JSON.parse(fetchMock.mock.calls[1][1].body).textQuery).toMatch(/urgencias veterinarias/);
    const ranked = rankVets(r, { lat: 37.9, lng: -3 }, new Date(2026, 11, 5, 18));
    expect(ranked.map((v) => v.place.name)).toEqual(["Urgencias Veterinarias 24h", "Veterinario lejos", "Clínica cerca"]);
    expect(ranked[0]).toMatchObject({ urgent: true, estimated: true });
  });
});
