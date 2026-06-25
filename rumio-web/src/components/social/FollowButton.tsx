"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { UserPlus, UserCheck } from "lucide-react";

import { Button } from "@/components/ui/button";
import { followUser, unfollowUser } from "@/lib/api";
import { useAuth } from "@/lib/auth";

export function FollowButton({ username }: { username: string }) {
  const { user } = useAuth();
  const router = useRouter();
  const [following, setFollowing] = useState(false);
  const [pending, setPending] = useState(false);

  // Don't show a follow button on your own profile.
  if (user && user.username === username) return null;

  async function toggle() {
    if (!user) {
      router.push("/login");
      return;
    }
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
    <Button variant={following ? "outline" : "default"} onClick={toggle} disabled={pending}>
      {following ? (
        <>
          <UserCheck className="h-4 w-4" /> Following
        </>
      ) : (
        <>
          <UserPlus className="h-4 w-4" /> Follow
        </>
      )}
    </Button>
  );
}
