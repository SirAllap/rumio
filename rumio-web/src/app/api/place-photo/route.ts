import { NextResponse, type NextRequest } from "next/server";

import { PHOTO_NAME, PHOTO_WIDTHS, placesKey } from "@/lib/showcase/photos";

/**
 * Redirects to a Google Maps contributor photo. The photo itself is never
 * stored; only the short redirect is cached at the edge.
 */
export async function GET(req: NextRequest) {
  const key = placesKey();
  const name = req.nextUrl.searchParams.get("n") ?? "";
  const w = Number(req.nextUrl.searchParams.get("w"));
  if (!key || !PHOTO_NAME.test(name) || !(PHOTO_WIDTHS as readonly number[]).includes(w)) {
    return new NextResponse(null, { status: 404 });
  }
  try {
    const res = await fetch(
      `https://places.googleapis.com/v1/${name}/media?maxWidthPx=${w}&skipHttpRedirect=true`,
      { headers: { "X-Goog-Api-Key": key }, next: { revalidate: 43200 } },
    );
    if (!res.ok) return new NextResponse(null, { status: 404 });
    const { photoUri } = (await res.json()) as { photoUri?: string };
    if (!photoUri?.startsWith("https://")) return new NextResponse(null, { status: 404 });
    const out = NextResponse.redirect(photoUri, 302);
    out.headers.set("Cache-Control", "public, max-age=3600, s-maxage=43200");
    return out;
  } catch {
    return new NextResponse(null, { status: 502 });
  }
}
