import Link from "next/link";

import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="container flex min-h-[60vh] flex-col items-center justify-center gap-4 text-center">
      <p className="text-6xl font-bold text-primary">404</p>
      <h1 className="text-2xl font-semibold">This trail doesn&apos;t exist</h1>
      <p className="max-w-md text-muted-foreground">
        The page or route you&apos;re looking for couldn&apos;t be found.
      </p>
      <div className="flex gap-3">
        <Link href="/">
          <Button>Go home</Button>
        </Link>
        <Link href="/explore">
          <Button variant="outline">Explore routes</Button>
        </Link>
      </div>
    </div>
  );
}
