"use client";

import { useEffect, useState } from "react";
import { Trophy } from "lucide-react";

import { useLoginGate } from "@/components/auth/LoginGate";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { joinChallenge, listChallenges } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { Challenge } from "@/lib/types";
import { ACTIVITY_LABELS, formatApiError } from "@/lib/utils";

function formatChallengeDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function daysRemaining(endDate: string): string {
  const end = new Date(endDate);
  const now = new Date();
  if (end < now) return "Ended";
  const days = Math.ceil((end.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
  return `${days} day${days !== 1 ? "s" : ""} left`;
}

export default function ChallengesPage() {
  const { user } = useAuth();
  const { requireAuth } = useLoginGate();
  const [challenges, setChallenges] = useState<Challenge[]>([]);
  const [loading, setLoading] = useState(true);
  const [joining, setJoining] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    listChallenges()
      .then((d) => setChallenges(d.results))
      .catch(() => setChallenges([]))
      .finally(() => setLoading(false));
  }, []);

  async function join(id: number) {
    if (!user && !(await requireAuth("Log in to join challenges and earn badges."))) return;
    setError(null);
    setJoining(id);
    try {
      const participation = await joinChallenge(id);
      setChallenges((prev) =>
        prev.map((c) =>
          c.id === id
            ? {
                ...c,
                joined: true,
                participants_count: c.participants_count + 1,
                progress: participation.progress,
                completed: participation.completed_at != null,
              }
            : c
        )
      );
    } catch (err) {
      setError(formatApiError(err, "Could not join the challenge."));
    } finally {
      setJoining(null);
    }
  }

  return (
    <div className="container py-8">
      <h1 className="mb-1 flex items-center gap-2 text-2xl font-semibold">
        <Trophy className="h-6 w-6 text-primary" /> Community challenges
      </h1>
      <p className="mb-6 text-sm text-muted-foreground">
        Join a challenge and complete routes to make progress.
      </p>

      {error && <p className="mb-4 text-sm text-destructive">{error}</p>}

      {loading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <Card key={i}>
              <CardHeader>
                <Skeleton className="h-6 w-2/3" />
                <div className="flex gap-2">
                  <Skeleton className="h-5 w-20 rounded-full" />
                  <Skeleton className="h-5 w-16 rounded-full" />
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-5/6" />
                <Skeleton className="h-3 w-1/2" />
                <Skeleton className="h-10 w-full" />
              </CardContent>
            </Card>
          ))}
        </div>
      ) : challenges.length === 0 ? (
        <p className="text-muted-foreground">No challenges right now. Check back soon.</p>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {challenges.map((c) => (
            <Card key={c.id}>
              <CardHeader>
                <CardTitle>{c.title}</CardTitle>
                <div className="flex gap-2">
                  {c.activity_type && (
                    <Badge variant="secondary">
                      {ACTIVITY_LABELS[c.activity_type] ?? c.activity_type}
                    </Badge>
                  )}
                  <Badge variant="outline">Goal: {c.target_count}</Badge>
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                <p className="text-sm text-muted-foreground">{c.description}</p>
                <p className="text-xs text-muted-foreground">
                  {formatChallengeDate(c.start_date)} → {formatChallengeDate(c.end_date)}
                  <span className="ml-2 font-medium">{daysRemaining(c.end_date)}</span>
                  {" · "}{c.participants_count} participants
                </p>
                {c.joined && (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-xs font-medium">
                      <span className={c.completed ? "text-primary" : "text-muted-foreground"}>
                        {c.completed ? "Completed 🎉" : "Your progress"}
                      </span>
                      <span className="text-muted-foreground">
                        {Math.min(c.progress, c.target_count)} / {c.target_count}
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full rounded-full bg-primary transition-all"
                        style={{
                          width: `${Math.min(
                            100,
                            c.target_count > 0
                              ? (c.progress / c.target_count) * 100
                              : 0
                          )}%`,
                        }}
                      />
                    </div>
                  </div>
                )}
                <Button
                  className="w-full"
                  variant={c.joined ? "outline" : "default"}
                  disabled={c.joined || joining === c.id}
                  onClick={() => join(c.id)}
                >
                  {c.joined
                    ? c.completed
                      ? "Completed"
                      : "Joined"
                    : joining === c.id
                      ? "Joining…"
                      : "Join challenge"}
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
