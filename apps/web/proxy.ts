import { NextRequest, NextResponse } from "next/server";
import { getSessionCookie } from "better-auth/cookies";

export async function proxy(request: NextRequest) {
  const sessionCookie = getSessionCookie(request);
  if (!sessionCookie) {
    // Email links land people on the page they came for.
    const signIn = new URL("/sign-in", request.url);
    signIn.searchParams.set("next", request.nextUrl.pathname + request.nextUrl.search);
    return NextResponse.redirect(signIn);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/overview", "/websites/:path*", "/issues/:path*", "/history", "/analytics", "/reports/:path*",
    "/integrations", "/team", "/billing", "/settings", "/routes/:path*",
  ],
};
