import Link from "next/link";
import { Heart, Mountain, Route as RouteIcon } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { StarRatingDisplay } from "@/components/ui/StarRating";
import type { RouteListItem } from "@/lib/types";
import {
  ACTIVITY_LABELS,
  DIFFICULTY_LABELS,
  ROUTE_TAGS,
  formatDistance,
  formatDuration,
  formatElevation,
} from "@/lib/utils";

export function RouteCard({ route }: { route: RouteListItem }) {
  return (
    <Link href={`/routes/${route.id}`}>
      <Card className="h-full overflow-hidden transition-shadow hover:shadow-md">
        <div className="aspect-[16/9] w-full bg-muted">
          {route.thumbnail ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={route.thumbnail}
              alt={route.title}
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-muted-foreground">
              <RouteIcon className="h-10 w-10" />
            </div>
          )}
        </div>
        <CardContent className="space-y-2 p-4">
          <div className="flex items-center gap-2">
            <Badge variant="secondary">
              {ACTIVITY_LABELS[route.activity_type] ?? route.activity_type}
            </Badge>
            <Badge variant="outline">
              {DIFFICULTY_LABELS[route.difficulty] ?? route.difficulty}
            </Badge>
          </div>
          <h3 className="line-clamp-1 font-semibold">{route.title}</h3>
          <div className="flex items-center justify-between">
            <p className="text-xs text-muted-foreground">by {route.user}</p>
            {route.rating_avg != null && (
              <StarRatingDisplay
                value={route.rating_avg}
                count={route.rating_count}
                size={12}
              />
            )}
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 pt-1 text-sm text-muted-foreground">
            <span className="flex items-center gap-1">
              <RouteIcon className="h-4 w-4" /> {formatDistance(route.distance_km)}
            </span>
            <span className="flex items-center gap-1">
              <Mountain className="h-4 w-4" /> {formatElevation(route.elevation_gain_m)}
            </span>
            <span>{formatDuration(route.duration_min)}</span>
            <span className="flex items-center gap-1">
              <Heart className="h-4 w-4" /> {route.likes_count}
            </span>
          </div>
          {route.tags.length > 0 && (
            <div className="flex flex-wrap gap-1 pt-1">
              {route.tags.slice(0, 3).map((t) => (
                <span
                  key={t}
                  className="rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground"
                >
                  {ROUTE_TAGS[t] ?? t}
                </span>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </Link>
  );
}
