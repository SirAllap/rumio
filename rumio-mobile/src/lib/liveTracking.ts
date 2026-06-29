import {
  postTrackingPings,
  startTrackingSession,
  stopTrackingSession,
} from "./api";
import type { TrackPoint } from "./gpx";
import type { TrackingSession } from "./types";

// How often buffered fixes are flushed to the server while sharing live.
const FLUSH_MS = 10_000;

/**
 * Drives a premium "share live location" session: creates a TrackingSession,
 * buffers GPS fixes and flushes them on an interval, and ends the session on
 * stop. All network work is best-effort — a failed flush re-queues its fixes so
 * a transient error never drops the trail, and a failed stop is swallowed.
 */
export class LiveTracker {
  session: TrackingSession | null = null;
  private token: string | null = null;
  private buffer: { lng: number; lat: number; altitude?: number | null }[] = [];
  private timer: ReturnType<typeof setInterval> | null = null;

  async start(title?: string): Promise<TrackingSession> {
    const session = await startTrackingSession(title);
    this.session = session;
    this.token = session.token;
    this.timer = setInterval(() => {
      void this.flush();
    }, FLUSH_MS);
    return session;
  }

  push(points: TrackPoint[]) {
    if (!this.token || points.length === 0) return;
    for (const p of points) {
      this.buffer.push({
        lng: p.longitude,
        lat: p.latitude,
        altitude: p.altitude ?? null,
      });
    }
  }

  private async flush() {
    if (!this.token || this.buffer.length === 0) return;
    const batch = this.buffer;
    this.buffer = [];
    try {
      await postTrackingPings(this.token, batch);
    } catch {
      // Re-queue so a transient failure doesn't lose fixes.
      this.buffer = batch.concat(this.buffer);
    }
  }

  async stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    await this.flush();
    const token = this.token;
    this.token = null;
    this.session = null;
    if (token) {
      try {
        await stopTrackingSession(token);
      } catch {
        /* best effort — the session auto-stales server-side */
      }
    }
  }
}
