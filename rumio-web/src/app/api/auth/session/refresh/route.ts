import { NextRequest, NextResponse } from "next/server";

import {
  API_URL,
  REFRESH_COOKIE,
  clearCookie,
  refreshCookie,
  sameOrigin,
} from "../_shared";

// Mint a fresh access token from the httpOnly refresh cookie. With rotation on,
// the API returns a new refresh token too, which we write back to the cookie.
export async function POST(request: NextRequest): Promise<NextResponse> {
  if (!sameOrigin(request)) {
    return NextResponse.json({ detail: "Bad origin." }, { status: 403 });
  }
  const rt = request.cookies.get(REFRESH_COOKIE)?.value;
  if (!rt) {
    return NextResponse.json({ detail: "No session." }, { status: 401 });
  }

  let upstream: Response;
  try {
    upstream = await fetch(`${API_URL}/api/auth/refresh/`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refresh: rt }),
    });
  } catch {
    // Network blip — keep the cookie so the client can retry later.
    return NextResponse.json({ detail: "Auth service unavailable." }, { status: 502 });
  }

  const data = await upstream.json().catch(() => ({}));
  if (upstream.status === 400 || upstream.status === 401) {
    // The refresh token is invalid/expired/blacklisted — drop the dead cookie.
    const res = NextResponse.json(data, { status: upstream.status });
    res.cookies.delete(clearCookie);
    return res;
  }
  if (!upstream.ok) {
    // API waking up, deploying or rate-limiting: keep the session cookie.
    return NextResponse.json(data, { status: upstream.status });
  }

  const res = NextResponse.json({ access: data.access });
  if (data.refresh) res.cookies.set(refreshCookie(data.refresh));
  return res;
}
