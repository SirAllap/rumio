import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { RouteCard } from "@/components/route/RouteCard";
import { FollowButton } from "@/components/social/FollowButton";
import { ApiError, getUser, getUserRoutes } from "@/lib/api";
import type { RouteListItem, User } from "@/lib/types";

export const dynamic = "force-dynamic";

async function loadProfile(username: string): Promise<User | null> {
  try {
    return await getUser(username);
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return null;
    throw e;
  }
}

export async function generateMetadata({
  params,
}: {
  params: { username: string };
}): Promise<Metadata> {
  const user = await loadProfile(params.username);
  if (!user) return { title: "User not found" };
  return {
    title: `${user.name || user.username}`,
    description: user.bio || `Routes shared by ${user.username} on Rumio.`,
  };
}

export default async function ProfilePage({
  params,
}: {
  params: { username: string };
}) {
  const user = await loadProfile(params.username);
  if (!user) notFound();

  let routes: RouteListItem[] = [];
  try {
    routes = (await getUserRoutes(params.username)).results;
  } catch {
    routes = [];
  }

  return (
    <div className="container py-8">
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="flex h-16 w-16 items-center justify-center overflow-hidden rounded-full bg-primary/10 text-2xl font-bold text-primary">
            {user.avatar ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={user.avatar} alt={user.username} className="h-full w-full object-cover" />
            ) : (
              user.username.charAt(0).toUpperCase()
            )}
          </div>
          <div>
            <h1 className="text-2xl font-bold">{user.name || user.username}</h1>
            <p className="text-sm text-muted-foreground">@{user.username}</p>
            <div className="mt-1 flex gap-4 text-sm text-muted-foreground">
              <span>{user.routes_count} routes</span>
              <span>{user.followers_count} followers</span>
              <span>{user.following_count} following</span>
            </div>
          </div>
        </div>
        <FollowButton username={user.username} />
      </div>

      {user.bio && <p className="mb-6 max-w-2xl text-sm">{user.bio}</p>}

      <h2 className="mb-4 text-xl font-semibold">Routes</h2>
      {routes.length === 0 ? (
        <p className="text-muted-foreground">No public routes yet.</p>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {routes.map((route) => (
            <RouteCard key={route.id} route={route} />
          ))}
        </div>
      )}
    </div>
  );
}
