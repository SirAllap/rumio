import Link from "next/link";

import { UserList } from "@/components/social/UserList";
import { getFollowing } from "@/lib/api";
import type { User } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function FollowingPage(
  props: {
    params: Promise<{ username: string }>;
  }
) {
  const params = await props.params;
  let users: User[] = [];
  try {
    users = (await getFollowing(params.username)).results;
  } catch {
    users = [];
  }
  return (
    <div className="container max-w-xl py-8">
      <Link href={`/profile/${params.username}`} className="text-sm text-primary">
        ← @{params.username}
      </Link>
      <h1 className="mb-4 mt-2 text-2xl font-semibold">Following</h1>
      <UserList users={users} />
    </div>
  );
}
