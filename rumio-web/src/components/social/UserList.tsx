import Image from "next/image";
import Link from "next/link";

import type { User } from "@/lib/types";

export function UserList({ users }: { users: User[] }) {
  if (users.length === 0) {
    return <p className="text-muted-foreground">Nobody here yet.</p>;
  }
  return (
    <ul className="divide-y rounded-lg border">
      {users.map((u) => (
        <li key={u.id}>
          <Link
            href={`/profile/${u.username}`}
            className="flex items-center gap-3 p-3 hover:bg-accent"
          >
            <div className="relative flex h-10 w-10 items-center justify-center overflow-hidden rounded-full bg-primary/10 font-bold text-primary">
              {u.avatar ? (
                <Image
                  src={u.avatar}
                  alt={u.username}
                  fill
                  sizes="40px"
                  className="object-cover"
                />
              ) : (
                u.username.charAt(0).toUpperCase()
              )}
            </div>
            <div>
              <div className="font-medium">{u.name || u.username}</div>
              <div className="text-xs text-muted-foreground">@{u.username}</div>
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}
