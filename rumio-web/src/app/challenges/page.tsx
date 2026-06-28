"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Trophy } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
  const router = useRouter();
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
    if (!user) {
      router.push("/login");
      return;
    }
    setError(null);
    setJoining(id);
    try {
      await joinChallenge(id);
      setChallenges((prev) =>
        prev.map((c) =>
          c.id === id
            ? { ...c, joined: true, participants_count: c.participants_count + 1 }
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
        <p className="text-muted-foreground">Loading…</p>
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
                <Button
                  className="w-full"
                  variant={c.joined ? "outline" : "default"}
                  disabled={c.joined || joining === c.id}
                  onClick={() => join(c.id)}
                >
                  {c.joined
                    ? "Joined"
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
