import { cache, Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronRight, Download, FileDown } from "lucide-react";

import RouteMap from "@/components/map/RouteMap";
import { ActivityIcon } from "@/components/route/ActivityIcon";
import { AddPhoto } from "@/components/route/AddPhoto";
import { ElevationChart } from "@/components/route/ElevationChartLazy";
import { RouteOwnerActions } from "@/components/route/RouteOwnerActions";
import { RoutePhotoGrid } from "@/components/route/RoutePhotoGrid";
import { RouteStats } from "@/components/route/RouteStats";
import { TripWeatherPlanner } from "@/components/route/TripWeatherPlanner";
import { WeatherWidget } from "@/components/route/WeatherWidget";
import { CommentSection } from "@/components/social/CommentSection";
import { ConditionSection } from "@/components/social/ConditionSection";
import { AddToListButton } from "@/components/social/AddToListButton";
import { LikeSaveBar } from "@/components/social/LikeSaveBar";
import { ReportButton } from "@/components/social/ReportButton";
import { NearbyRoutes } from "@/components/route/NearbyRoutes";
import { ShareButton } from "@/components/route/ShareButton";
import { SendToPhoneButton } from "@/components/route/SendToPhoneButton";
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
import { isShowcaseRoute, routeSummary, ShowcaseRoutePage } from "@/components/showcase/RoutePage";
import type { ShowcaseRouteDetail } from "@/lib/showcase/data";

import "../../showcase.css";

// Memoized per request so generateMetadata and the page body share a single
// getRoute() call instead of fetching twice (#139).
const loadRoute = cache(async (id: string): Promise<RouteDetail | null> => {
  try {
    return await getRoute(id);
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return null;
    throw e;
  }
});

export async function generateMetadata(
  props: {
    params: Promise<{ id: string }>;
  }
): Promise<Metadata> {
  const params = await props.params;
  const route = await loadRoute(params.id);
  if (!route) return { title: "Route not found" };
  if (isShowcaseRoute(route as unknown as ShowcaseRouteDetail)) return showcaseMetadata(route as unknown as ShowcaseRouteDetail);

  const description =
    route.description?.slice(0, 160) ||
    `${formatDistance(route.distance_km)} · ${formatElevation(
      route.elevation_gain_m
    )} elevation gain · ${
      ACTIVITY_LABELS[route.activity_type] ?? route.activity_type
    }`;

  const images = route.thumbnail ? [{ url: route.thumbnail }] : undefined;

  return {
    title: route.title,
    description,
    alternates: { canonical: `/routes/${route.id}` },
    openGraph: {
      title: route.title,
      description,
      type: "article",
      url: `/routes/${route.id}`,
      images,
    },
    twitter: {
      card: "summary_large_image",
      title: route.title,
      description,
      images: route.thumbnail ? [route.thumbnail] : undefined,
    },
  };
}

function showcaseMetadata(r: ShowcaseRouteDetail): Metadata {
  const { title, f, lede } = routeSummary(r);
  const pageTitle = `${title}: ${f.distanceLabel}, mapa y GPX · Rumio`;
  const description = (
    `${title}: ${f.distanceLabel}${f.up ? `, +${f.up} m` : ""}, ${f.time} con paradas. ` +
    (lede || "Dónde aparcar, perros, tiempo, mapa y GPX.")
  ).slice(0, 160);
  const images = r.thumbnail ? [{ url: r.thumbnail }] : undefined;
  return {
    title: { absolute: pageTitle },
    description,
    alternates: { canonical: `/routes/${r.id}` },
    openGraph: { title: pageTitle, description, type: "article", locale: "es_ES", siteName: "Rumio", url: `/routes/${r.id}`, images },
    twitter: { card: "summary_large_image", title: pageTitle, description, images: r.thumbnail ? [r.thumbnail] : undefined },
  };
}

// JSON-LD structured data for the route — eligible for rich results and gives
// search engines machine-readable distance/elevation/rating/geo (#143).
function routeJsonLd(route: RouteDetail) {
  const start = route.start_point?.coordinates;
  const data: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "ExerciseAction",
    name: route.title,
    description: route.description || undefined,
    sportActivityLocation: {
      "@type": "SportsActivityLocation",
      name: route.title,
      ...(start
        ? {
            geo: {
              "@type": "GeoCoordinates",
              latitude: start[1],
              longitude: start[0],
            },
          }
        : {}),
    },
    distance: `${route.distance_km} km`,
  };
  if (route.thumbnail) data.image = route.thumbnail;
  if (route.rating_avg != null && route.reviews_count > 0) {
    data.aggregateRating = {
      "@type": "AggregateRating",
      ratingValue: route.rating_avg,
      reviewCount: route.reviews_count,
      bestRating: 5,
      worstRating: 1,
    };
  }
  return data;
}

// Sidebar weather, fetched in its own async component so the third-party
// Open-Meteo call doesn't block streaming of the primary route content (#154).
async function WeatherWidgetAsync({ lat, lng }: { lat: number; lng: number }) {
  const weather = await getWeather(lat, lng);
  return <WeatherWidget weather={weather} />;
}

export default async function RoutePage(
  props: {
    params: Promise<{ id: string }>;
  }
) {
  const params = await props.params;
  const route = await loadRoute(params.id);
  if (!route) notFound();
  if (isShowcaseRoute(route as unknown as ShowcaseRouteDetail)) {
    return <ShowcaseRoutePage r={route as unknown as ShowcaseRouteDetail} />;
  }

  const start = route.start_point?.coordinates;
  const activityLabel = ACTIVITY_LABELS[route.activity_type] ?? route.activity_type;

  return (
    <article className="container max-w-6xl py-6 sm:py-8">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(routeJsonLd(route)) }}
      />
      {/* Breadcrumb / context */}
      <nav className="mb-4 flex items-center gap-1.5 text-sm text-muted-foreground">
        <Link href="/explore" className="hover:text-foreground">
          Explore
        </Link>
        <ChevronRight className="h-4 w-4" />
        <span className="text-foreground">{activityLabel}</span>
      </nav>

      {/* Title block */}
      <header className="mb-5">
        <div className="flex items-start gap-3">
          <ActivityIcon activityType={route.activity_type} className="mt-1 h-11 w-11" />
          <div className="min-w-0 flex-1">
            <div className="mb-1.5 flex flex-wrap items-center gap-2">
              <Badge variant="secondary">{activityLabel}</Badge>
              <Badge variant="outline">
                {DIFFICULTY_LABELS[route.difficulty] ?? route.difficulty}
              </Badge>
              {route.route_type && (
                <Badge variant="outline">
                  {ROUTE_TYPE_LABELS[route.route_type] ?? route.route_type}
                </Badge>
              )}
            </div>
            <h1 className="break-words text-2xl font-extrabold tracking-tight sm:text-4xl">
              {route.title}
            </h1>
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
              <p className="text-sm text-muted-foreground">
                by{" "}
                <Link
                  href={`/profile/${route.user}`}
                  className="font-medium text-primary hover:underline"
                >
                  {route.user}
                </Link>
              </p>
              {route.rating_avg != null && (
                <StarRatingDisplay
                  value={route.rating_avg}
                  count={route.reviews_count}
                />
              )}
            </div>
            {route.tags.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {route.tags.map((t) => (
                  <Badge key={t} variant="secondary">
                    {ROUTE_TAGS[t] ?? t}
                  </Badge>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Action bar */}
        <div className="mt-5 flex flex-wrap items-center gap-2 border-y py-3">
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
          <SendToPhoneButton routeId={route.id} />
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
          <ReportButton targetType="route" targetId={route.id} label="route" />
        </div>
      </header>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="min-w-0 space-y-6 lg:col-span-2">
          {/* Hero map */}
          <div className="h-[340px] overflow-hidden rounded-2xl border sm:h-[460px]">
            <RouteMap route={route} />
          </div>

          <RouteStats route={route} />

          {route.description && (
            <section>
              <h2 className="mb-2 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Itinerary description
              </h2>
              <p className="whitespace-pre-line break-words leading-relaxed text-foreground/90">
                {route.description}
              </p>
            </section>
          )}

          <section>
            <h2 className="mb-3 text-xs font-bold uppercase tracking-wider text-muted-foreground">
              Elevation profile
            </h2>
            <ElevationChart profile={route.elevation_profile} />
          </section>

          <section>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Photos
              </h2>
              <AddPhoto routeId={route.id} />
            </div>
            {route.photos.length > 0 ? (
              <RoutePhotoGrid photos={route.photos} routeTitle={route.title} />
            ) : (
              <p className="text-sm text-muted-foreground">No photos yet.</p>
            )}
          </section>
        </div>

        <aside className="min-w-0 space-y-6">
          {/* Download CTA card */}
          <div className="rounded-2xl border bg-card p-4">
            <p className="mb-3 text-xs font-bold uppercase tracking-wider text-muted-foreground">
              Take it with you
            </p>
            <div className="space-y-2">
              <a href={gpxDownloadUrl(route.id)} className="block">
                <Button className="w-full" size="lg">
                  <Download className="h-4 w-4" /> Download GPX
                </Button>
              </a>
              <a href={kmlDownloadUrl(route.id)} className="block">
                <Button variant="outline" className="w-full" size="lg">
                  <FileDown className="h-4 w-4" /> Export KML
                </Button>
              </a>
            </div>
          </div>

          {start ? (
            <Suspense fallback={<WeatherWidget weather={null} />}>
              <WeatherWidgetAsync lat={start[1]} lng={start[0]} />
            </Suspense>
          ) : (
            <WeatherWidget weather={null} />
          )}
          {start && (
            <TripWeatherPlanner
              lat={start[1]}
              lng={start[0]}
              durationMin={route.duration_min}
            />
          )}
          {route.latest_condition && (
            <div className="rounded-2xl border-l-4 border-primary bg-primary/5 p-4 text-sm">
              <p className="font-semibold">
                Latest condition: {route.latest_condition.status_label}
              </p>
              {route.latest_condition.note && (
                <p className="mt-1 text-muted-foreground">
                  {route.latest_condition.note}
                </p>
              )}
              <p className="mt-1.5 text-xs text-muted-foreground">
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
