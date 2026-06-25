"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { getComments, postComment } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { Comment } from "@/lib/types";

export function CommentSection({ routeId }: { routeId: number }) {
  const { user } = useAuth();
  const [comments, setComments] = useState<Comment[]>([]);
  const [body, setBody] = useState("");
  const [pending, setPending] = useState(false);

  useEffect(() => {
    getComments(routeId).then(setComments).catch(() => setComments([]));
  }, [routeId]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!body.trim()) return;
    setPending(true);
    try {
      const created = await postComment(routeId, body.trim());
      setComments((prev) => [created, ...prev]);
      setBody("");
    } finally {
      setPending(false);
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
          <Button type="submit" disabled={pending || !body.trim()}>
            Post comment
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
              <span className="text-xs text-muted-foreground">
                {new Date(c.created_at).toLocaleDateString()}
              </span>
            </div>
            <p className="mt-1 text-sm">{c.body}</p>
          </li>
        ))}
        {comments.length === 0 && (
          <li className="text-sm text-muted-foreground">No comments yet.</li>
        )}
      </ul>
    </div>
  );
}
