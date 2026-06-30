"use client";

import { useEffect, useState } from "react";
import { Ban } from "lucide-react";

import { useLoginGate } from "@/components/auth/LoginGate";
import { Button } from "@/components/ui/button";
import { blockUser, getUserState, unblockUser } from "@/lib/api";
import { useAuth } from "@/lib/auth";

export function BlockButton({ username }: { username: string }) {
  const { user } = useAuth();
  const { requireAuth } = useLoginGate();
  const [blocked, setBlocked] = useState(false);
  const [pending, setPending] = useState(false);

  // The profile is server-rendered anonymously; reconcile block state on mount.
  useEffect(() => {
    if (user && user.username !== username) {
      getUserState(username)
        .then((u) => setBlocked(!!u.is_blocked))
        .catch(() => {});
    }
  }, [user, username]);

  if (user && user.username === username) return null;

  async function toggle() {
    if (!user && !(await requireAuth())) return;
    setPending(true);
    const next = !blocked;
    setBlocked(next);
    try {
      await (next ? blockUser(username) : unblockUser(username));
    } catch {
      setBlocked(!next);
    } finally {
      setPending(false);
    }
  }

  return (
    <Button
      variant={blocked ? "default" : "outline"}
      size="sm"
      onClick={toggle}
      disabled={pending}
      aria-pressed={blocked}
      title={blocked ? `Unblock ${username}` : `Block ${username}`}
    >
      <Ban className="h-4 w-4" aria-hidden="true" /> {blocked ? "Unblock" : "Block"}
    </Button>
  );
}
