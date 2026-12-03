import { useEffect, useState } from "react";

// Google's own "no content" endpoint: tiny, fast, and if it answers, Google's
// map tiles load too.
const PROBE_URL = "https://clients3.google.com/generate_204";
const PROBE_TIMEOUT_MS = 4000;

async function probe(): Promise<boolean> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), PROBE_TIMEOUT_MS);
  try {
    const res = await fetch(PROBE_URL, { method: "GET", signal: ctrl.signal, cache: "no-store" });
    return res.status < 500;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Whether the online map can load right now. `true` until the first probe
 * says otherwise, then re-checked every `everyMs` (on a trail the signal
 * comes and goes). Used to show the downloaded topo map only with no signal —
 * drawn over Google's map when online it looked like two maps glued together.
 */
export function useMapOnline(everyMs = 30_000): boolean {
  const [online, setOnline] = useState(true);
  useEffect(() => {
    let alive = true;
    const check = () => void probe().then((ok) => alive && setOnline(ok));
    check();
    const id = setInterval(check, everyMs);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [everyMs]);
  return online;
}
