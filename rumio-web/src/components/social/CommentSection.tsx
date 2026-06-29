"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { deleteComment, getComments, postComment } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { Comment } from "@/lib/types";
import { formatApiError } from "@/lib/utils";

export function CommentSection({ routeId }: { routeId: number }) {
  const { user } = useAuth();
  const [comments, setComments] = useState<Comment[]>([]);
  const [body, setBody] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getComments(routeId).then(setComments).catch(() => setComments([]));
  }, [routeId]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!body.trim()) return;
    setPending(true);
    setError(null);
    try {
      const created = await postComment(routeId, body.trim());
      setComments((prev) => [...prev, created]);
      setBody(""); // keep nothing on success
    } catch (err) {
      // Keep the draft so the user can retry.
      setError(formatApiError(err, "Could not post your comment."));
    } finally {
      setPending(false);
    }
  }

  async function removeComment(id: number) {
    // Capture only the item being deleted. On failure re-insert just that
    // comment with a functional updater, rather than restoring a whole-array
    // snapshot, so an overlapping concurrent delete isn't resurrected (#134).
    const removed = comments.find((c) => c.id === id);
    setComments((cs) => cs.filter((c) => c.id !== id));
    try {
      await deleteComment(id);
    } catch {
      if (removed) {
        setComments((cs) =>
          cs.some((c) => c.id === removed.id)
            ? cs
            : [...cs, removed].sort(
                (a, b) =>
                  new Date(a.created_at).getTime() -
                  new Date(b.created_at).getTime()
              )
        );
      }
    }
  }

  return (
    <div className="space-y-4">
      <h2 className="text-lg font-semibold">Comments ({comments.length})</h2>

      {user ? (
        <form onSubmit={submit} className="space-y-2">
          <Textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Share your experience on this route…"
          />
          {error && <p className="text-sm text-destructive">{error}</p>}
          <Button type="submit" disabled={pending || !body.trim()}>
            {pending ? "Posting…" : "Post comment"}
          </Button>
        </form>
      ) : (
        <p className="text-sm text-muted-foreground">
          <Link href="/login" className="text-primary underline">
            Log in
          </Link>{" "}
          to leave a comment.
        </p>
      )}

      <ul className="space-y-3">
        {comments.map((c) => (
          <li key={c.id} className="rounded-lg border p-3">
            <div className="flex items-center justify-between text-sm">
              <Link href={`/profile/${c.user}`} className="font-medium">
                {c.user}
              </Link>
              <div className="flex items-center gap-2">
                <span className="text-xs text-muted-foreground">
                  {new Date(c.created_at).toLocaleDateString()}
                </span>
                {user?.username === c.user && (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-6 w-6 text-destructive hover:text-destructive"
                    onClick={() => removeComment(c.id)}
                    aria-label="Delete comment"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                )}
              </div>
            </div>
            <p className="mt-1 break-words text-sm">{c.body}</p>
          </li>
        ))}
        {comments.length === 0 && (
          <li className="text-sm text-muted-foreground">No comments yet.</li>
        )}
      </ul>
    </div>
  );
}
