"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ApiError, createRoute } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { ACTIVITY_LABELS } from "@/lib/utils";

export default function NewRoutePage() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (!loading && !user) router.replace("/login?next=/routes/new");
  }, [loading, user, router]);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setPending(true);
    try {
      const formEl = e.currentTarget;
      const form = new FormData(formEl);
      // Send is_public explicitly: an unchecked checkbox is otherwise absent,
      // which the API treats as public by default.
      const isPublic = (formEl.elements.namedItem("is_public") as HTMLInputElement)
        ?.checked;
      form.set("is_public", isPublic ? "true" : "false");
      const route = await createRoute(form);
      router.push(`/routes/${route.id}`);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(
          typeof err.data === "object"
            ? JSON.stringify(err.data)
            : "Upload failed. Check your GPX file."
        );
      } else {
        setError("Something went wrong.");
      }
      setPending(false);
    }
  }

  if (loading || !user) return null;

  return (
    <div className="container max-w-2xl py-8">
      <Card>
        <CardHeader>
          <CardTitle>Upload a route</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={submit} className="space-y-4">
            <div>
              <Label htmlFor="gpx_file">GPX file</Label>
              <Input
                id="gpx_file"
                name="gpx_file"
                type="file"
                accept=".gpx,application/gpx+xml"
                required
              />
              <p className="mt-1 text-xs text-muted-foreground">
                Distance, elevation gain, duration and difficulty are computed
                automatically from your GPX.
              </p>
            </div>
            <div>
              <Label htmlFor="title">Title</Label>
              <Input id="title" name="title" required />
            </div>
            <div>
              <Label htmlFor="description">Description</Label>
              <Textarea id="description" name="description" />
            </div>
            <div>
              <Label htmlFor="activity_type">Activity</Label>
              <select
                id="activity_type"
                name="activity_type"
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                defaultValue="hiking"
              >
                {Object.entries(ACTIVITY_LABELS).map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="is_public" value="true" defaultChecked />
              Public route
            </label>

            {error && <p className="text-sm text-destructive">{error}</p>}

            <Button type="submit" disabled={pending}>
              {pending ? "Uploading…" : "Upload route"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
