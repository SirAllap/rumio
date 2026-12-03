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
