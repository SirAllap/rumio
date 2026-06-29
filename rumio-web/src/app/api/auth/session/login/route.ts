import { NextRequest, NextResponse } from "next/server";

import { API_URL, refreshCookie, sameOrigin } from "../_shared";

// Exchange username/password for tokens, then stash the refresh token in a
// first-party httpOnly cookie and hand only the access token back to the
// browser.
export async function POST(request: NextRequest): Promise<NextResponse> {
  if (!sameOrigin(request)) {
    return NextResponse.json({ detail: "Bad origin." }, { status: 403 });
  }
  const body = await request.json().catch(() => null);
  if (!body?.username || !body?.password) {
    return NextResponse.json(
      { detail: "username and password are required." },
      { status: 400 },
    );
  }

  let upstream: Response;
  try {
    upstream = await fetch(`${API_URL}/api/auth/login/`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: body.username,
        password: body.password,
      }),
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
