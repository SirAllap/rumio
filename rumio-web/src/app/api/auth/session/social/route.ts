import { NextRequest, NextResponse } from "next/server";

import { API_URL, refreshCookie, sameOrigin } from "../_shared";

// Exchange a provider ID token for Rumio tokens via the API, then stash the
// refresh token in the first-party httpOnly cookie (same model as password
// login) and return only the access token.
export async function POST(request: NextRequest): Promise<NextResponse> {
  if (!sameOrigin(request)) {
    return NextResponse.json({ detail: "Bad origin." }, { status: 403 });
  }
  const body = await request.json().catch(() => null);
  if (!body?.provider || !body?.id_token) {
    return NextResponse.json(
      { detail: "provider and id_token are required." },
      { status: 400 },
    );
  }

  let upstream: Response;
  try {
    upstream = await fetch(`${API_URL}/api/auth/social/`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ provider: body.provider, id_token: body.id_token }),
    });
  } catch {
    return NextResponse.json({ detail: "Auth service unavailable." }, { status: 502 });
  }

  const data = await upstream.json().catch(() => ({}));
  if (!upstream.ok) {
    return NextResponse.json(data, { status: upstream.status });
  }

  const res = NextResponse.json({ access: data.access });
  res.cookies.set(refreshCookie(data.refresh));
  return res;
}
