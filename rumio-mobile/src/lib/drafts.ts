import { File, Paths } from "expo-file-system";

import type { TrackPoint } from "./gpx";

export interface DraftWaypoint {
  name: string;
  point: [number, number]; // [lng, lat]
  description?: string;
  photo?: { uri: string; name: string; type: string };
}

/**
 * A recording in progress or finished-but-not-yet-uploaded, persisted to the
 * document directory so a hike survives the app being killed, the phone dying,
 * or simply being offline at the trailhead.
 */
export interface RecordingDraft {
  points: TrackPoint[];
  waypoints: DraftWaypoint[];
  title: string;
  activity: string;
  tags: string[];
  isPublic: boolean;
  distanceM: number;
  elevationM: number;
  elapsed: number;
  savedAt: number;
}

const FILE_NAME = "rumio-recording-draft.json";

// Document dir (not cache) so the OS won't reclaim it under storage pressure.
const draftFile = () => new File(Paths.document, FILE_NAME);

/** Persist the current recording. Best-effort — never throws. */
export function saveDraft(draft: RecordingDraft): void {
  try {
    const f = draftFile();
    f.create({ overwrite: true });
    f.write(JSON.stringify(draft));
  } catch {
    /* persistence is best-effort; losing a write shouldn't crash recording */
  }
}

/** Load a saved recording, or null if there isn't one (or it's unreadable). */
export async function loadDraft(): Promise<RecordingDraft | null> {
  try {
    const f = draftFile();
    if (!f.exists) return null;
    const txt = await f.text();
    if (!txt) return null;
    const draft = JSON.parse(txt) as RecordingDraft;
    return Array.isArray(draft.points) ? draft : null;
  } catch {
    return null;
  }
}

/** Remove the saved recording (after a successful upload or a discard). */
export function clearDraft(): void {
  try {
    const f = draftFile();
    if (f.exists) f.delete();
  } catch {
    /* ignore */
  }
}
