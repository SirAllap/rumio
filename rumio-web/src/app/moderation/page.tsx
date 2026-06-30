"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Ban, Check, Eye, EyeOff, ShieldAlert, Trash2 } from "lucide-react";

import { Button, buttonVariants } from "@/components/ui/button";
import {
  hideContent,
  listReports,
  purgeContent,
  resolveReport,
  restoreContent,
  suspendUser,
  type ReportFilters,
} from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { ModerationReport } from "@/lib/types";
import { formatApiError, formatRelativeTime } from "@/lib/utils";

const STATUSES = ["pending", "reviewed", "actioned", "dismissed"];
const REASONS = ["spam", "inappropriate", "harassment", "dangerous", "other"];
const TYPES = ["route", "comment", "user"];

// Only route/comment targets can be hidden; user reports lead to suspension.
const HIDEABLE = new Set(["route", "comment"]);

export default function ModerationPage() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();

  const [filters, setFilters] = useState<ReportFilters>({ status: "pending" });
  const [reports, setReports] = useState<ModerationReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<number | null>(null);

  const isSuper = !!user?.is_superuser;

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await listReports(filters);
      setReports(data.results);
    } catch (e) {
      setError(formatApiError(e, "Could not load reports."));
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    if (user?.can_moderate) void load();
  }, [user, load]);

  // Gate: redirect non-moderators away.
  useEffect(() => {
    if (!authLoading && !user?.can_moderate) router.replace("/");
  }, [authLoading, user, router]);

  if (authLoading) return null;
  if (!user?.can_moderate) {
    return (
      <div className="container py-16 text-center text-muted-foreground">
        Not authorized.
      </div>
    );
  }

  async function act(id: number, fn: () => Promise<unknown>) {
    setBusy(id);
    try {
      await fn();
      await load();
    } catch (e) {
      setError(formatApiError(e, "Action failed."));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="container max-w-4xl py-6">
      <div className="mb-4 flex items-center gap-2">
        <ShieldAlert className="h-6 w-6 text-primary" />
        <h1 className="text-2xl font-bold">Moderation</h1>
      </div>

      {/* Filters */}
      <div className="mb-4 flex flex-wrap gap-2">
        <Select
          label="Status"
          value={filters.status ?? ""}
          options={STATUSES}
          onChange={(v) => setFilters((f) => ({ ...f, status: v }))}
        />
        <Select
          label="Reason"
          value={filters.reason ?? ""}
          options={REASONS}
          onChange={(v) => setFilters((f) => ({ ...f, reason: v }))}
        />
        <Select
          label="Type"
          value={filters.type ?? ""}
          options={TYPES}
          onChange={(v) => setFilters((f) => ({ ...f, type: v }))}
        />
      </div>

      {error && <p className="mb-4 text-sm text-destructive">{error}</p>}

      {loading ? (
        <p className="text-muted-foreground">Loading…</p>
      ) : reports.length === 0 ? (
        <p className="text-muted-foreground">No reports match these filters.</p>
      ) : (
        <ul className="space-y-3">
          {reports.map((r) => (
            <li
              key={r.id}
              className="rounded-lg border bg-card p-4 shadow-sm"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-sm">
                    <span className="rounded bg-muted px-2 py-0.5 font-medium">
                      {r.target_type}
                    </span>
                    <span className="font-semibold text-destructive">{r.reason}</span>
                    {r.report_count > 1 && (
                      <span className="rounded-full bg-destructive/10 px-2 py-0.5 text-xs font-bold text-destructive">
                        ×{r.report_count} reports
                      </span>
                    )}
                    {r.target.is_hidden && (
                      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-700">
                        hidden
                      </span>
                    )}
                  </div>
                  <TargetPreview report={r} />
                  <p className="mt-1 text-xs text-muted-foreground">
                    by @{r.reporter} · {formatRelativeTime(r.created_at)}
                    {r.note ? ` · “${r.note}”` : ""}
                  </p>
                </div>
              </div>

              {/* Actions */}
              <div className="mt-3 flex flex-wrap gap-2">
                {r.target_type === "route" && r.target.id && (
                  <Link
                    href={`/routes/${r.target.id}`}
                    target="_blank"
                    className={buttonVariants({ size: "sm", variant: "outline" })}
                  >
                    <Eye className="h-4 w-4" /> View
                  </Link>
                )}
                {HIDEABLE.has(r.target_type) &&
                  r.target.id &&
                  (r.target.is_hidden ? (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy === r.id}
                      onClick={() =>
                        act(r.id, () =>
                          restoreContent(
                            r.target_type as "route" | "comment",
                            r.target.id!,
                          ),
                        )
                      }
                    >
                      <Eye className="h-4 w-4" /> Restore
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      disabled={busy === r.id}
                      onClick={() =>
                        act(r.id, () =>
                          hideContent(
                            r.target_type as "route" | "comment",
                            r.target.id!,
                            r.reason,
                          ),
                        )
                      }
                    >
                      <EyeOff className="h-4 w-4" /> Hide
                    </Button>
                  ))}
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy === r.id}
                  onClick={() => act(r.id, () => resolveReport(r.id, "dismissed"))}
                >
                  <Check className="h-4 w-4" /> Dismiss
                </Button>
                {isSuper && r.target.owner && (
                  <Button
                    size="sm"
                    variant="destructive"
                    disabled={busy === r.id}
                    onClick={() => {
                      if (window.confirm(`Suspend @${r.target.owner}? They won't be able to sign in.`))
                        void act(r.id, () => suspendUser(r.target.owner!, r.reason));
                    }}
                  >
                    <Ban className="h-4 w-4" /> Suspend owner
                  </Button>
                )}
                {isSuper && HIDEABLE.has(r.target_type) && r.target.id && (
                  <Button
                    size="sm"
                    variant="destructive"
                    disabled={busy === r.id}
                    onClick={() => {
                      if (window.confirm("Permanently delete this content? This cannot be undone."))
                        void act(r.id, () =>
                          purgeContent(
                            r.target_type as "route" | "comment",
                            r.target.id!,
                            r.reason,
                          ),
                        );
                    }}
                  >
                    <Trash2 className="h-4 w-4" /> Purge
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function TargetPreview({ report }: { report: ModerationReport }) {
  const t = report.target;
  if (t.deleted) return <p className="mt-1 text-sm italic text-muted-foreground">(content already deleted)</p>;
  if (report.target_type === "route")
    return (
      <p className="mt-1 truncate text-sm font-medium">
        {t.title} <span className="text-muted-foreground">· @{t.owner}</span>
      </p>
    );
  if (report.target_type === "comment")
    return (
      <p className="mt-1 text-sm">
        “{t.body}” <span className="text-muted-foreground">· @{t.owner}</span>
      </p>
    );
  if (report.target_type === "user")
    return (
      <p className="mt-1 text-sm font-medium">
        @{t.username} {t.is_active === false && <span className="text-destructive">(suspended)</span>}
      </p>
    );
  return null;
}

function Select({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: string[];
  onChange: (v: string) => void;
}) {
  return (
    <label className="flex items-center gap-1 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <select
        className="rounded-md border bg-background px-2 py-1"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value="">All</option>
        {options.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </select>
    </label>
  );
}
