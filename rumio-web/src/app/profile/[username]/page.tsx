import { cache } from "react";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";

import { BlockButton } from "@/components/social/BlockButton";
import { FollowButton } from "@/components/social/FollowButton";
import { ReportButton } from "@/components/social/ReportButton";
import { BadgeShelf } from "@/components/profile/BadgeShelf";
import { ProfileRouteTabs } from "@/components/profile/ProfileRouteTabs";
import { ProfileStats } from "@/components/profile/ProfileStats";
import { ApiError, getUser } from "@/lib/api";
import type { User } from "@/lib/types";

export const dynamic = "force-dynamic";

// Memoized per request so generateMetadata and the page body share one
// getUser() call instead of fetching twice (#139).
const loadProfile = cache(async (username: string): Promise<User | null> => {
  try {
    return await getUser(username);
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return null;
    throw e;
  }
});

export async function generateMetadata(
  props: {
    params: Promise<{ username: string }>;
  }
): Promise<Metadata> {
  const params = await props.params;
  const user = await loadProfile(params.username);
  if (!user) return { title: "User not found" };
  return {
    title: `${user.name || user.username}`,
    description: user.bio || `Routes shared by ${user.username} on Rumio.`,
    alternates: { canonical: `/profile/${user.username}` },
  };
}

export default async function ProfilePage(
  props: {
    params: Promise<{ username: string }>;
  }
) {
  const params = await props.params;
  const user = await loadProfile(params.username);
  if (!user) notFound();

  return (
    <div className="container py-8">
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="relative flex h-16 w-16 items-center justify-center overflow-hidden rounded-full bg-primary/10 text-2xl font-bold text-primary">
            {user.avatar ? (
              <Image
                src={user.avatar}
                alt={user.username}
                fill
                sizes="64px"
                className="object-cover"
              />
            ) : (
              user.username.charAt(0).toUpperCase()
            )}
          </div>
          <div>
            <h1 className="text-2xl font-bold">{user.name || user.username}</h1>
            <p className="text-sm text-muted-foreground">@{user.username}</p>
            <div className="mt-1 flex gap-4 text-sm text-muted-foreground">
              <span>{user.routes_count} routes</span>
              <Link href={`/profile/${user.username}/followers`} className="hover:text-primary">
                {user.followers_count} followers
              </Link>
              <Link href={`/profile/${user.username}/following`} className="hover:text-primary">
                {user.following_count} following
              </Link>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <FollowButton username={user.username} />
          <BlockButton username={user.username} />
          <ReportButton targetType="user" targetId={user.id} label="user" />
        </div>
      </div>

      {user.bio && <p className="mb-6 max-w-2xl text-sm">{user.bio}</p>}

      <ProfileStats username={user.username} />
      <BadgeShelf username={user.username} />
      <ProfileRouteTabs username={user.username} />
    </div>
  );
}
