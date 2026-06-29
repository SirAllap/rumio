"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { Camera, Footprints } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  addCompletionPhoto,
  completeRoute,
  getCompletions,
} from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { Completion } from "@/lib/types";
import { formatApiError } from "@/lib/utils";

export function TripReportSection({ routeId }: { routeId: number }) {
  const { user } = useAuth();
  const [reports, setReports] = useState<Completion[]>([]);
  const [note, setNote] = useState("");
  const [files, setFiles] = useState<FileList | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    getCompletions(routeId).then(setReports).catch(() => setReports([]));
  }, [routeId]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    setError(null);
    try {
      const completion = await completeRoute(routeId, note.trim());
      if (files && files.length) {
        for (const file of Array.from(files)) {
          const form = new FormData();
          form.append("photo", file);
          // Sequential keeps memory low and order stable.
          // eslint-disable-next-line no-await-in-loop
          await addCompletionPhoto(completion.id, form);
        }
      }
      // Re-fetch so the new report shows with its uploaded photos.
      setReports(await getCompletions(routeId));
      setNote("");
      setFiles(null);
      if (fileRef.current) fileRef.current.value = "";
    } catch (err) {
      setError(formatApiError(err, "Could not share your trip report."));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="space-y-3">
      <h2 className="flex items-center gap-2 text-lg font-semibold">
        <Footprints className="h-5 w-5 text-primary" /> Trip reports
      </h2>

      {user ? (
        <form onSubmit={submit} className="space-y-2 rounded-lg border p-3">
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Share how it went — trail notes, highlights, tips…"
            rows={2}
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
          />
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
              <Camera className="h-4 w-4" />
              <span>{files?.length ? `${files.length} photo(s)` : "Add photos"}</span>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={(e) => setFiles(e.target.files)}
              />
            </label>
            <Button
              type="submit"
              size="sm"
              disabled={pending || (!note.trim() && !files?.length)}
              className="ml-auto"
            >
              {pending ? "Sharing…" : "Share trip report"}
            </Button>
          </div>
          {error && <p className="text-sm text-destructive">{error}</p>}
        </form>
      ) : null}

      <ul className="space-y-3">
        {reports.map((r) => (
          <li key={r.id} className="rounded-lg border p-3">
            <div className="flex items-center gap-2">
              <div className="relative flex h-7 w-7 items-center justify-center overflow-hidden rounded-full bg-primary/10 text-xs font-bold text-primary">
                {r.user_avatar ? (
                  <Image
                    src={r.user_avatar}
                    alt={r.user}
                    fill
                    sizes="28px"
                    className="object-cover"
                  />
                ) : (
                  r.user.charAt(0).toUpperCase()
                )}
              </div>
              <span className="text-sm font-medium">{r.user}</span>
              <span className="ml-auto text-xs text-muted-foreground">
                {new Date(r.completed_on).toLocaleDateString()}
              </span>
            </div>
            {r.note && <p className="mt-2 break-words text-sm">{r.note}</p>}
            {r.photos.length > 0 && (
              <div className="mt-2 flex gap-2 overflow-x-auto">
                {r.photos.map((p, i) => (
                  <div
                    key={p.id}
                    className="relative h-24 w-24 flex-none overflow-hidden rounded-md"
                  >
                    <Image
                      src={p.photo}
                      alt={`${r.user}'s trip report — photo ${i + 1} of ${r.photos.length}`}
                      fill
                      sizes="96px"
                      className="object-cover"
                    />
                  </div>
                ))}
              </div>
            )}
          </li>
        ))}
        {reports.length === 0 && (
          <li className="text-sm text-muted-foreground">
            No trip reports yet — be the first to share how this route went.
          </li>
        )}
      </ul>
    </div>
  );
}
