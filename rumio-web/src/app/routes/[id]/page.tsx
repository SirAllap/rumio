import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Download } from "lucide-react";

import RouteMap from "@/components/map/RouteMap";
import { AddPhoto } from "@/components/route/AddPhoto";
import { ElevationChart } from "@/components/route/ElevationChart";
import { RouteOwnerActions } from "@/components/route/RouteOwnerActions";
import { RouteStats } from "@/components/route/RouteStats";
import { TripWeatherPlanner } from "@/components/route/TripWeatherPlanner";
import { WeatherWidget } from "@/components/route/WeatherWidget";
import { CommentSection } from "@/components/social/CommentSection";
import { ConditionSection } from "@/components/social/ConditionSection";
import { AddToListButton } from "@/components/social/AddToListButton";
import { LikeSaveBar } from "@/components/social/LikeSaveBar";
import { NearbyRoutes } from "@/components/route/NearbyRoutes";
import { ShareButton } from "@/components/route/ShareButton";
import { ReviewSection } from "@/components/social/ReviewSection";
import { TripReportSection } from "@/components/social/TripReportSection";
import { StarRatingDisplay } from "@/components/ui/StarRating";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ApiError, getRoute, gpxDownloadUrl, kmlDownloadUrl } from "@/lib/api";
import type { RouteDetail } from "@/lib/types";
import {
  ACTIVITY_LABELS,
  DIFFICULTY_LABELS,
  ROUTE_TAGS,
  ROUTE_TYPE_LABELS,
  formatDistance,
  formatElevation,
} from "@/lib/utils";
import { getWeather } from "@/lib/weather";

async function loadRoute(id: string): Promise<RouteDetail | null> {
  try {
    return await getRoute(id);
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return null;
    throw e;
  }
}

export async function generateMetadata({
  params,
}: {
  params: { id: string };
}): Promise<Metadata> {
  const route = await loadRoute(params.id);
  if (!route) return { title: "Route not found" };

  const description =
    route.description?.slice(0, 160) ||
    `${formatDistance(route.distance_km)} · ${formatElevation(
      route.elevation_gain_m
    )} elevation gain · ${
      ACTIVITY_LABELS[route.activity_type] ?? route.activity_type
    }`;

  return {
    title: route.title,
    description,
    openGraph: {
      title: route.title,
      description,
      type: "article",
      images: route.thumbnail ? [{ url: route.thumbnail }] : undefined,
    },
  };
}

export default async function RoutePage({
  params,
}: {
  params: { id: string };
}) {
  const route = await loadRoute(params.id);
  if (!route) notFound();

  const start = route.start_point?.coordinates;
  const weather = start ? await getWeather(start[1], start[0]) : null;

  return (
    <article className="container py-8">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="mb-2 flex items-center gap-2">
            <Badge variant="secondary">
              {ACTIVITY_LABELS[route.activity_type] ?? route.activity_type}
            </Badge>
            <Badge variant="outline">
              {DIFFICULTY_LABELS[route.difficulty] ?? route.difficulty}
            </Badge>
            {route.route_type && (
              <Badge variant="outline">
                {ROUTE_TYPE_LABELS[route.route_type] ?? route.route_type}
              </Badge>
            )}
          </div>
          <h1 className="break-words text-3xl font-bold">{route.title}</h1>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <p className="text-sm text-muted-foreground">
              by{" "}
              <Link href={`/profile/${route.user}`} className="text-primary">
                {route.user}
              </Link>
            </p>
            {route.rating_avg != null && (
              <StarRatingDisplay value={route.rating_avg} count={route.reviews_count} />
            )}
          </div>
          {route.tags.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {route.tags.map((t) => (
                <Badge key={t} variant="secondary">
                  {ROUTE_TAGS[t] ?? t}
                </Badge>
              ))}
            </div>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <RouteOwnerActions routeId={route.id} owner={route.user} />
          <LikeSaveBar
            routeId={route.id}
            initialLikes={route.likes_count}
            initialLiked={route.is_liked}
            initialSaved={route.is_saved}
            initialCompleted={route.is_completed}
          />
          <AddToListButton routeId={route.id} />
          <ShareButton title={route.title} />
          <a href={gpxDownloadUrl(route.id)}>
            <Button variant="outline">
              <Download className="h-4 w-4" /> GPX
            </Button>
          </a>
          <a href={kmlDownloadUrl(route.id)}>
            <Button variant="outline">
              <Download className="h-4 w-4" /> KML
            </Button>
          </a>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <div className="h-[420px] overflow-hidden rounded-lg border">
            <RouteMap route={route} />
          </div>
          <RouteStats route={route} />
          {route.description && (
            <p className="whitespace-pre-line text-sm leading-relaxed">
              {route.description}
            </p>
          )}
          <div>
            <h2 className="mb-2 text-lg font-semibold">Elevation profile</h2>
            <ElevationChart profile={route.elevation_profile} />
          </div>
          <div>
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-lg font-semibold">Photos</h2>
              <AddPhoto routeId={route.id} />
            </div>
            {route.photos.length > 0 ? (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {route.photos.map((p) => (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    key={p.id}
                    src={p.photo}
                    alt="Route photo"
                    className="aspect-square w-full rounded-lg object-cover"
                  />
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">No photos yet.</p>
            )}
          </div>
        </div>

        <aside className="space-y-6">
          <WeatherWidget weather={weather} />
          {start && (
            <TripWeatherPlanner
              lat={start[1]}
              lng={start[0]}
              durationMin={route.duration_min}
            />
          )}
          {route.latest_condition && (
            <div className="rounded-lg border-l-4 border-primary bg-muted/50 p-3 text-sm">
              <p className="font-medium">
                Latest condition: {route.latest_condition.status_label}
              </p>
              {route.latest_condition.note && (
                <p className="mt-0.5 text-muted-foreground">
                  {route.latest_condition.note}
                </p>
              )}
              <p className="mt-0.5 text-xs text-muted-foreground">
                {route.latest_condition.user} ·{" "}
                {new Date(route.latest_condition.created_at).toLocaleDateString()}
              </p>
            </div>
          )}
          <ConditionSection routeId={route.id} />
          <TripReportSection routeId={route.id} />
          <ReviewSection
            routeId={route.id}
            ratingAvg={route.rating_avg}
            ratingCount={route.reviews_count}
            myRating={route.my_rating}
          />
          <CommentSection routeId={route.id} />
        </aside>
      </div>

      <NearbyRoutes routeId={route.id} />
    </article>
  );
}
