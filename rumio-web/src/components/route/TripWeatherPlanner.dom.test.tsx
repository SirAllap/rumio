import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { TripWeatherPlanner } from "./TripWeatherPlanner";

/** A minimal Open-Meteo-shaped response for a calm day. */
function meteoResponse(date: string) {
  const time: string[] = [];
  const fill = <T,>(v: T) => Array.from({ length: 24 }, () => v);
  for (let h = 0; h < 24; h++) {
    time.push(`${date}T${String(h).padStart(2, "0")}:00`);
  }
  return {
    timezone: "Europe/Madrid",
    hourly: {
      time,
      temperature_2m: fill(16),
      apparent_temperature: fill(16),
      precipitation_probability: fill(5),
      precipitation: fill(0),
      windspeed_10m: fill(8),
      weathercode: fill(0),
      is_day: time.map((_, h) => (h >= 6 && h < 21 ? 1 : 0)),
    },
    daily: {
      time: [date],
      sunrise: [`${date}T06:30`],
      sunset: [`${date}T21:00`],
      temperature_2m_max: [20],
      temperature_2m_min: [12],
    },
  };
}

describe("TripWeatherPlanner", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("fetches and renders an averaged trip forecast", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      const date = new URL(url, "http://localhost").searchParams.get("date")!;
      return {
        ok: true,
        json: async () => meteoResponse(date),
      } as Response;
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<TripWeatherPlanner lat={41} lng={2} durationMin={180} />);

    // The averaged temperature shows up once the forecast resolves.
    expect(await screen.findByText("16°C")).toBeInTheDocument();
    expect(screen.getByText(/avg · feels 16°C/)).toBeInTheDocument();
    // Best-start suggestion is computed and shown.
    expect(screen.getByText(/Best start today/)).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalled();
  });

  it("falls back to a cached forecast when the network fails (offline)", async () => {
    // First render: succeeds and writes to the cache.
    const okFetch = vi.fn(async (url: string) => {
      const date = new URL(url, "http://localhost").searchParams.get("date")!;
      return { ok: true, json: async () => meteoResponse(date) } as Response;
    });
    vi.stubGlobal("fetch", okFetch);
    const { unmount } = render(
      <TripWeatherPlanner lat={41} lng={2} durationMin={180} />
    );
    await screen.findByText("16°C");
    unmount();

    // Age the cached entry so the component re-fetches instead of serving it.
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i)!;
      const v = JSON.parse(window.localStorage.getItem(key)!);
      v.fetchedAt = Date.now() - 2 * 60 * 60 * 1000;
      window.localStorage.setItem(key, JSON.stringify(v));
    }

    // Second render: network fails, so it should serve the (stale) cache and
    // flag offline.
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("offline");
      })
    );
    render(<TripWeatherPlanner lat={41} lng={2} durationMin={180} />);
    await waitFor(() =>
      expect(screen.getByText(/saved forecast \(offline\)/)).toBeInTheDocument()
    );
    expect(screen.getByText("16°C")).toBeInTheDocument();
  });
});
