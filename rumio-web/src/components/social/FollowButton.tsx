"use client";

import { useEffect, useState } from "react";
import { UserPlus, UserCheck } from "lucide-react";

import { useLoginGate } from "@/components/auth/LoginGate";
import { Button } from "@/components/ui/button";
import { followUser, getUserState, unfollowUser } from "@/lib/api";
import { useAuth } from "@/lib/auth";

export function FollowButton({ username }: { username: string }) {
  const { user } = useAuth();
  const { requireAuth } = useLoginGate();
  const [following, setFollowing] = useState(false);
  const [pending, setPending] = useState(false);

  // The profile page is server-rendered anonymously, so reconcile the viewer's
  // follow state on mount.
  useEffect(() => {
    if (user && user.username !== username) {
      getUserState(username)
        .then((u) => setFollowing(u.is_following))
        .catch(() => {});
    }
  }, [user, username]);

  // Don't show a follow button on your own profile.
  if (user && user.username === username) return null;

  async function toggle() {
    if (!user && !(await requireAuth(`Log in to follow ${username} and other explorers.`)))
      return;
    setPending(true);
    const next = !following;
    setFollowing(next);
    try {
      await (next ? followUser(username) : unfollowUser(username));
    } catch {
      setFollowing(!next);
    } finally {
      setPending(false);
    }
  }

  return (
    <Button
      variant={following ? "default" : "outline"}
      onClick={toggle}
      disabled={pending}
      aria-pressed={following}
      aria-label={following ? `Unfollow ${username}` : `Follow ${username}`}
      title={following ? `Unfollow ${username}` : "Follow this explorer"}
    >
      {following ? (
        <>
          <UserCheck className="h-4 w-4" aria-hidden="true" /> Following
        </>
      ) : (
        <>
          <UserPlus className="h-4 w-4" aria-hidden="true" /> Follow
        </>
      )}
    </Button>
  );
}
