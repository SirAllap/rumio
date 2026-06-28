"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { StarRatingDisplay, StarRatingInput } from "@/components/ui/StarRating";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { deleteReview, getReviews, postReview } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { Review } from "@/lib/types";
import { formatApiError } from "@/lib/utils";

export function ReviewSection({
  routeId,
  ratingAvg,
  ratingCount,
  myRating,
}: {
  routeId: number;
  ratingAvg: number | null;
  ratingCount: number;
  myRating: number | null;
}) {
  const { user } = useAuth();
  const [reviews, setReviews] = useState<Review[]>([]);
  const [rating, setRating] = useState(myRating ?? 0);
  const [body, setBody] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getReviews(routeId).then(setReviews).catch(() => setReviews([]));
  }, [routeId]);

  // Pre-fill the form with the user's existing written review.
  useEffect(() => {
    if (user) {
      const mine = reviews.find((r) => r.user === user.username);
      if (mine) setBody((b) => (b ? b : mine.body));
    }
  }, [reviews, user]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!rating) {
      setError("Pick a star rating first.");
      return;
    }
    setPending(true);
    setError(null);
    try {
      const saved = await postReview(routeId, rating, body.trim());
      setReviews((prev) => {
        const without = prev.filter((r) => r.user !== saved.user);
        return [saved, ...without];
      });
    } catch (err) {
      setError(formatApiError(err, "Could not save your review."));
    } finally {
      setPending(false);
    }
  }

  async function removeMine() {
    if (!user) return;
    const prev = reviews;
    setReviews((rs) => rs.filter((r) => r.user !== user.username));
    setRating(0);
    setBody("");
    try {
      await deleteReview(routeId);
    } catch {
      setReviews(prev);
    }
  }

  const mine = user ? reviews.find((r) => r.user === user.username) : undefined;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">Reviews ({ratingCount})</h2>
        <StarRatingDisplay value={ratingAvg} />
      </div>

      {user ? (
        <form onSubmit={submit} className="space-y-2 rounded-lg border p-4">
          <p className="text-sm font-medium">
            {mine ? "Update your review" : "Rate this route"}
          </p>
          <StarRatingInput value={rating} onChange={setRating} disabled={pending} />
          <Textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Share trail conditions, tips, what you loved… (optional)"
          />
          {error && <p className="text-sm text-destructive">{error}</p>}
          <div className="flex items-center gap-2">
            <Button type="submit" disabled={pending || !rating}>
              {pending ? "Saving…" : mine ? "Update review" : "Post review"}
            </Button>
            {mine && (
              <Button type="button" variant="ghost" onClick={removeMine}>
                Delete
              </Button>
            )}
          </div>
        </form>
      ) : (
        <p className="text-sm text-muted-foreground">
          <Link href="/login" className="text-primary underline">
            Log in
          </Link>{" "}
          to rate and review this route.
        </p>
      )}

      <ul className="space-y-3">
        {reviews.map((r) => (
          <li key={r.id} className="rounded-lg border p-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <Link href={`/profile/${r.user}`} className="text-sm font-medium">
                  {r.user}
                </Link>
                {user?.username === r.user && (
                  <Badge variant="secondary" className="text-xs">You</Badge>
                )}
              </div>
              <span className="text-xs text-muted-foreground">
                {new Date(r.created_at).toLocaleDateString()}
              </span>
            </div>
            <StarRatingDisplay value={r.rating} size={14} className="mt-1" />
            {r.body && <p className="mt-1 break-words text-sm">{r.body}</p>}
          </li>
        ))}
        {reviews.length === 0 && (
          <li className="text-sm text-muted-foreground">
            No reviews yet. Be the first to rate it.
          </li>
        )}
      </ul>
    </div>
  );
}
