"use client";

import { useEffect, useState, use } from "react";

import TrackMap from "@/components/map/TrackMap";
import { ApiError, getTrackingSession } from "@/lib/api";
import type { TrackingSession } from "@/lib/types";

// Poll cadence for the live track. Short enough to feel live, light on the API.
const POLL_MS = 4000;

export default function TrackPage(props: { params: Promise<{ token: string }> }) {
  const params = use(props.params);
  const { token } = params;
  const [session, setSession] = useState<TrackingSession | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setInterval> | null = null;

    async function load() {
      try {
        const data = await getTrackingSession(token);
        if (!active) return;
        setSession(data);
        setError(false);
        // Stop polling once the activity has ended.
        if (!data.is_active && timer) {
          clearInterval(timer);
          timer = null;
        }
      } catch (err) {
        if (!active) return;
        setError(true);
        // A 4xx means the share link is invalid or expired and won't recover —
        // stop polling so a forgotten tab doesn't hit the API every 4s forever.
        // Transient (network / 5xx) errors keep polling so an active track
        // heals itself once connectivity returns.
        if (err instanceof ApiError && err.status >= 400 && err.status < 500 && timer) {
          clearInterval(timer);
          timer = null;
        }
      }
    }

    load();
    timer = setInterval(load, POLL_MS);
    return () => {
      active = false;
      if (timer) clearInterval(timer);
    };
  }, [token]);

  if (error) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-2 px-4 text-center">
        <h1 className="text-xl font-bold">Live track unavailable</h1>
        <p className="text-muted-foreground">
          This share link is invalid or the session has expired.
        </p>
      </div>
    );
  }

  if (!session) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center text-muted-foreground">
        Loading live track…
      </div>
    );
  }

  const who = session.owner_name || session.owner;
  const points = session.pings.length;

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-3 px-4 py-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold">
            {who} is sharing their location
          </h1>
          {session.title ? (
            <p className="text-sm text-muted-foreground">{session.title}</p>
          ) : null}
        </div>
        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-semibold ${
            session.is_active
              ? "bg-green-100 text-green-800"
              : "bg-muted text-muted-foreground"
          }`}
        >
          <span
            className={`h-2 w-2 rounded-full ${
              session.is_active ? "animate-pulse bg-green-600" : "bg-gray-400"
            }`}
          />
          {session.is_active ? "Live" : "Ended"}
        </span>
      </div>

      <div className="h-[70vh] overflow-hidden rounded-lg border">
        <TrackMap pings={session.pings} />
      </div>

      <p className="text-center text-xs text-muted-foreground">
        {points} location{points === 1 ? "" : "s"} · shared via Rumio
      </p>
    </div>
  );
}
