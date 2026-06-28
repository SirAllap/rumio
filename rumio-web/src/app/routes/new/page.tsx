"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import RoutePlanner from "@/components/map/RoutePlanner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { createRoute, createRouteFromPath } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { ACTIVITY_LABELS, ROUTE_TAGS, formatApiError } from "@/lib/utils";

type Mode = "upload" | "draw";

export default function NewRoutePage() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("upload");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  // Draw mode state
  const [points, setPoints] = useState<[number, number][]>([]);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [activity, setActivity] = useState("hiking");
  const [tags, setTags] = useState<string[]>([]);

  const toggleTag = (t: string) =>
    setTags((cur) => (cur.includes(t) ? cur.filter((x) => x !== t) : [...cur, t]));

  useEffect(() => {
    if (!loading && !user) router.replace("/login?next=/routes/new");
  }, [loading, user, router]);

  async function submitUpload(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setPending(true);
    try {
      const formEl = e.currentTarget;
      const form = new FormData(formEl);
      const isPublic = (formEl.elements.namedItem("is_public") as HTMLInputElement)
        ?.checked;
      form.set("is_public", isPublic ? "true" : "false");
      tags.forEach((t) => form.append("tags", t));
      const route = await createRoute(form);
      router.push(`/routes/${route.id}`);
    } catch (err) {
      setError(formatApiError(err, "Upload failed. Check your GPX file."));
      setPending(false);
    }
  }

  async function submitDraw() {
    setError(null);
    if (points.length < 2) {
      setError("Click on the map to draw at least two points.");
      return;
    }
    if (!title.trim()) {
      setError("Give your route a title.");
      return;
    }
    setPending(true);
    try {
      const route = await createRouteFromPath({
        title: title.trim(),
        description: description.trim() || undefined,
        activity_type: activity,
        tags,
        path: points,
      });
      router.push(`/routes/${route.id}`);
    } catch (err) {
      setError(formatApiError(err, "Could not save the route."));
      setPending(false);
    }
  }

  if (loading || !user) return null;

  const tagPicker = (
    <div>
      <Label>Tags</Label>
      <div className="flex flex-wrap gap-1.5 pt-1">
        {Object.entries(ROUTE_TAGS).map(([slug, label]) => {
          const on = tags.includes(slug);
          return (
            <button
              key={slug}
              type="button"
              onClick={() => toggleTag(slug)}
              aria-pressed={on}
              className={`rounded-full border px-3 py-1 text-xs transition-colors ${
                on
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-input bg-background hover:bg-muted"
              }`}
            >
              {label}
            </button>
          );
        })}
      </div>
    </div>
  );

  return (
    <div className="container max-w-3xl py-8">
      <Card>
        <CardHeader>
          <CardTitle>Add a route</CardTitle>
          <div className="flex gap-2 pt-2">
            <Button
              size="sm"
              variant={mode === "upload" ? "default" : "outline"}
              onClick={() => { setMode("upload"); setTags([]); }}
            >
              Upload GPX
            </Button>
            <Button
              size="sm"
              variant={mode === "draw" ? "default" : "outline"}
              onClick={() => { setMode("draw"); setTags([]); }}
            >
              Draw on map
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {mode === "upload" ? (
            <form onSubmit={submitUpload} className="space-y-4">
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
              {tagPicker}
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="is_public" value="true" defaultChecked />
                Public route
              </label>
              {error && <p className="text-sm text-destructive">{error}</p>}
              <Button type="submit" disabled={pending}>
                {pending ? "Uploading…" : "Upload route"}
              </Button>
            </form>
          ) : (
            <div className="space-y-4">
              <p className="text-xs text-muted-foreground">
                Click on the map to add points. Drawn routes have no elevation
                data (elevation gain shows as 0).
              </p>
              <div className="h-[360px] overflow-hidden rounded-lg border">
                <RoutePlanner
                  points={points}
                  onAdd={(lng, lat) => setPoints((p) => [...p, [lng, lat]])}
                />
              </div>
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground">
                  {points.length} point{points.length !== 1 ? "s" : ""}
                  {points.length < 2 && (
                    <span className="ml-1 text-muted-foreground/60">(at least 2 required)</span>
                  )}
                </span>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setPoints((p) => p.slice(0, -1))}
                    disabled={points.length === 0}
                  >
                    Undo
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setPoints([])}
                    disabled={points.length === 0}
                  >
                    Clear
                  </Button>
                </div>
              </div>
              <div>
                <Label htmlFor="d-title">Title</Label>
                <Input id="d-title" value={title} onChange={(e) => setTitle(e.target.value)} />
              </div>
              <div>
                <Label htmlFor="d-desc">Description</Label>
                <Textarea
                  id="d-desc"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="d-activity">Activity</Label>
                <select
                  id="d-activity"
                  value={activity}
                  onChange={(e) => setActivity(e.target.value)}
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                >
                  {Object.entries(ACTIVITY_LABELS).map(([v, l]) => (
                    <option key={v} value={v}>
                      {l}
                    </option>
                  ))}
                </select>
              </div>
              {tagPicker}
              {error && <p className="text-sm text-destructive">{error}</p>}
              <Button onClick={submitDraw} disabled={pending}>
                {pending ? "Saving…" : "Save route"}
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
