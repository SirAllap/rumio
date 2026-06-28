"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { CloudRain } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getConditions, postCondition } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { ConditionReport } from "@/lib/types";
import { CONDITION_LABELS, formatApiError } from "@/lib/utils";

export function ConditionSection({ routeId }: { routeId: number }) {
  const { user } = useAuth();
  const [reports, setReports] = useState<ConditionReport[]>([]);
  const [status, setStatus] = useState("good");
  const [note, setNote] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getConditions(routeId).then(setReports).catch(() => setReports([]));
  }, [routeId]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    setError(null);
    try {
      const created = await postCondition(routeId, status, note.trim());
      setReports((prev) => [created, ...prev]);
      setNote("");
    } catch (err) {
      setError(formatApiError(err, "Could not post the report."));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="space-y-3">
      <h2 className="flex items-center gap-2 text-lg font-semibold">
        <CloudRain className="h-5 w-5 text-primary" /> Trail conditions
      </h2>

      {user ? (
        <form onSubmit={submit} className="space-y-2 rounded-lg border p-3">
          <div className="flex flex-wrap gap-2">
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className="h-9 rounded-md border border-input bg-background px-2 text-sm"
            >
              {Object.entries(CONDITION_LABELS).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
            <Input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Optional note (e.g. bridge out at 3 km)"
              className="flex-1"
            />
          </div>
          {error && <p className="text-sm text-destructive">{error}</p>}
          <Button type="submit" size="sm" disabled={pending}>
            {pending ? "Posting…" : "Report condition"}
          </Button>
        </form>
      ) : (
        <p className="text-sm text-muted-foreground">
          <Link href="/login" className="text-primary underline">
            Log in
          </Link>{" "}
          to report trail conditions.
        </p>
      )}

      <ul className="space-y-2">
        {reports.map((r) => (
          <li key={r.id} className="rounded-lg border p-2 text-sm">
            <div className="flex items-center justify-between">
              <span className="font-medium">{r.status_label}</span>
              <span className="text-xs text-muted-foreground">
                {r.user} · {new Date(r.created_at).toLocaleDateString()}
              </span>
            </div>
            {r.note && <p className="mt-0.5 break-words text-muted-foreground">{r.note}</p>}
          </li>
        ))}
        {reports.length === 0 && (
          <li className="text-sm text-muted-foreground">
            No condition reports yet.
          </li>
        )}
      </ul>
    </div>
  );
}
