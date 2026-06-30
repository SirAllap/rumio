"use client";

import { useState } from "react";
import { Flag } from "lucide-react";

import { useLoginGate } from "@/components/auth/LoginGate";
import { Button } from "@/components/ui/button";
import { reportContent } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { ReportReason, ReportTargetType } from "@/lib/types";

const REASONS: { reason: ReportReason; label: string }[] = [
  { reason: "spam", label: "Spam or misleading" },
  { reason: "inappropriate", label: "Inappropriate or offensive" },
  { reason: "harassment", label: "Harassment or abuse" },
  { reason: "dangerous", label: "Dangerous or unsafe" },
  { reason: "other", label: "Other" },
];

export function ReportButton({
  targetType,
  targetId,
  label = "content",
}: {
  targetType: ReportTargetType;
  targetId: number;
  label?: string;
}) {
  const { user } = useAuth();
  const { requireAuth } = useLoginGate();
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState(false);
  const [pending, setPending] = useState(false);

  async function submit(reason: ReportReason) {
    setPending(true);
    try {
      await reportContent(targetType, targetId, reason);
      setDone(true);
      setOpen(false);
    } catch {
      /* leave the menu open so the user can retry */
    } finally {
      setPending(false);
    }
  }

  if (done) {
    return (
      <span className="text-sm text-muted-foreground">Reported — thank you</span>
    );
  }

  return (
    <div className="relative inline-block">
      <Button
        variant="outline"
        size="sm"
        onClick={async () => {
          if (user || (await requireAuth("Log in to report content."))) {
            setOpen((o) => !o);
          }
        }}
        aria-label={`Report ${label}`}
      >
        <Flag className="h-4 w-4" aria-hidden="true" /> Report
      </Button>
      {open && (
        <div className="absolute right-0 z-20 mt-1 w-56 rounded-md border bg-background p-1 shadow-md">
          <p className="px-2 py-1 text-xs text-muted-foreground">
            Why are you reporting this {label}?
          </p>
          {REASONS.map((r) => (
            <button
              key={r.reason}
              disabled={pending}
              onClick={() => submit(r.reason)}
              className="block w-full rounded px-2 py-1.5 text-left text-sm hover:bg-muted disabled:opacity-50"
            >
              {r.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
