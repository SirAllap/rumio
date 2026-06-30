import { NextResponse } from "next/server";

import { forecastUrl, tripDateRange } from "@/lib/weather";

// Same-origin proxy for Open-Meteo's hourly forecast. The trip planner runs in
// the browser, where the app's CSP `connect-src` is intentionally limited to
// 'self' (and the Rumio API) to prevent token exfiltration — so the client
// can't call Open-Meteo directly. It calls us instead and we fetch upstream
// server-side, where the CSP doesn't apply.

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export async function GET(request: Request): Promise<NextResponse> {
  const { searchParams } = new URL(request.url);
  const lat = Number(searchParams.get("lat"));
  const lng = Number(searchParams.get("lng"));
  const date = searchParams.get("date") ?? "";
  const durationMin = Number(searchParams.get("duration")) || 0;

  if (
    !Number.isFinite(lat) ||
    lat < -90 ||
    lat > 90 ||
    !Number.isFinite(lng) ||
    lng < -180 ||
    lng > 180 ||
    !DATE_RE.test(date)
  ) {
    return NextResponse.json({ error: "Invalid parameters" }, { status: 400 });
  }

  // Span the whole trip, not just the start day, clamped to today's forecast
  // horizon so a far-future long trip doesn't ask for data Open-Meteo lacks.
  const now = new Date();
  const todayIso = `${now.getUTCFullYear()}-${String(
    now.getUTCMonth() + 1
  ).padStart(2, "0")}-${String(now.getUTCDate()).padStart(2, "0")}`;
  const { startDate, endDate } = tripDateRange(date, durationMin, todayIso);

  try {
    // Cache upstream responses briefly: forecasts don't move minute-to-minute
    // and this shields Open-Meteo from repeated planner tweaks.
    const upstream = await fetch(forecastUrl(lat, lng, startDate, endDate), {
      next: { revalidate: 1800 },
    });
    if (!upstream.ok) {
      return NextResponse.json({ error: "Upstream error" }, { status: 502 });
    }
    const data = await upstream.json();
    // Let the CDN/browser cache the response (public weather data, no PII), so
    // repeated planner tweaks for the same trip don't even re-invoke this
    // function. Mirrors the 30-min upstream revalidate; serve-stale while it
    // refreshes in the background.
    return NextResponse.json(data, {
      headers: {
        "Cache-Control":
          "public, max-age=900, s-maxage=1800, stale-while-revalidate=600",
      },
    });
  } catch {
    return NextResponse.json({ error: "Fetch failed" }, { status: 502 });
  }
}
