import { File, Paths } from "expo-file-system";

import { postCondition } from "./api";

/** Trail-condition reports made without signal, sent later. */
interface QueuedReport {
  routeId: number;
  status: string;
  note: string;
  at: number;
}

const file = () => new File(Paths.document, "rumio-pending-reports.json");

function readAll(): QueuedReport[] {
  try {
    const f = file();
    return f.exists ? (JSON.parse(f.textSync()) as QueuedReport[]) : [];
  } catch {
    return [];
  }
}

function writeAll(items: QueuedReport[]): void {
  try {
    const f = file();
    if (!f.exists) f.create();
    f.write(JSON.stringify(items));
  } catch {
    // best effort
  }
}

/** Send now, or keep it for later when there's no signal. Returns true if sent. */
export async function sendReport(routeId: number, status: string, note: string): Promise<boolean> {
  try {
    await postCondition(routeId, status, note);
    return true;
  } catch {
    writeAll([...readAll(), { routeId, status, note, at: Date.now() }]);
    return false;
  }
}

/** Retry queued reports (called when the app opens / comes back). */
export async function flushReports(): Promise<number> {
  const items = readAll();
  if (items.length === 0) return 0;
  const left: QueuedReport[] = [];
  let sent = 0;
  for (const r of items) {
    try {
      await postCondition(r.routeId, r.status, r.note);
      sent++;
    } catch {
      left.push(r);
    }
  }
  writeAll(left);
  return sent;
}
