"use server";

import { cookies, headers } from "next/headers";
import { prisma } from "@beacon/db";
import { freeScanCookie, getFreeScan } from "@/app/dal/guest/get-guest-scan";
import { auth } from "@/lib/auth";
import { requestSite } from "@/lib/check-page";
import { generateCron } from "@/lib/cron";
import { getViewer } from "@/lib/get-session";
import { releaseScan, reserveScan, visitorNetwork } from "@/lib/guest-limits";
import { passedTurnstile } from "@/lib/turnstile";
import { registerRouteSchema } from "@/lib/zod-schemas";

type Result =
  | { id: string }
  /** `signUp` means an account, not another try, is the way forward. */
  | { error: string; signUp?: boolean };

/** Scans one page for a visitor without an account. */
export async function startGuestScan(input: {
  url: string;
  token?: string;
}): Promise<Result> {
  const parsed = registerRouteSchema.safeParse({ url: input?.url });
  if (!parsed.success)
    return { error: parsed.error.issues[0]?.message ?? "Enter a valid URL." };
  const page = new URL(parsed.data.url);

  const viewer = await getViewer();
  if (viewer && !viewer.isAnonymous)
    return { error: "You’re signed in. Add this page from Websites." };
  const used = await getFreeScan();
  if (used.state === "report") return { id: used.id };
  if (used.state === "used")
    return {
      error: "You’ve used your free scan.",
      signUp: true,
    };
  if (!(await passedTurnstile(input.token)))
    return { error: "We couldn’t confirm you’re a person. Try again." };

  const requestHeaders = await headers();
  const place = await reserveScan(visitorNetwork(requestHeaders), page.host);
  if ("error" in place) return { error: place.error!, signUp: true };
  const reached = await requestSite(page);
  if ("error" in reached) {
    await releaseScan(place.id);
    return { error: reached.error };
  }

  const userId =
    viewer?.id ??
    (await auth.api.signInAnonymous({ headers: requestHeaders })).user.id;
  const id = await prisma.$transaction(async (tx) => {
    // Only a failed scan gets this far twice. Replace it.
    await tx.scanJob.deleteMany({ where: { userId } });
    await tx.route.deleteMany({ where: { userId } });
    const route = await tx.route.create({
      data: {
        userId,
        url: page.href,
        metadata: {
          name: "",
          type: "",
          frequency: generateCron("weekly", "09:00", "0"),
        },
      },
      select: { id: true },
    });
    const scan = await tx.scanJob.create({
      data: { routeId: route.id, userId, dispatchPending: true },
      select: { id: true },
    });
    return scan.id;
  });
  (await cookies()).set(freeScanCookie, id, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 365 * 24 * 60 * 60,
  });
  return { id };
}
