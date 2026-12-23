import "server-only";
import { createHmac } from "node:crypto";
import { guestLifetime, prisma } from "@beacon/db";
import ipaddr from "ipaddr.js";

// One scan per visitor is the offer. These caps stop someone who clears
// cookies, and keep the daily scanning bill predictable. An office shares one
// address, so the network cap is higher than one.
const perNetwork = 5;
const attemptsPerNetwork = 20;
const perSite = 10;
const total = Number.parseInt(process.env.GUEST_SCAN_LIMIT ?? "", 10);
const perDay = Number.isFinite(total) ? total : 200;

/** Vercel sets x-real-ip itself, so a visitor can't choose it. */
export function visitorNetwork(headers: Headers) {
  const address = headers.get("x-real-ip")?.trim();
  if (!address || !ipaddr.isValid(address)) return null;
  const ip = ipaddr.process(address);
  // One IPv6 customer gets a whole /64.
  const network =
    ip.kind() === "ipv6"
      ? (ip as ipaddr.IPv6).parts.slice(0, 4).join(":")
      : ip.toString();
  return createHmac("sha256", process.env.BETTER_AUTH_SECRET!)
    .update("guest-network:" + network)
    .digest("hex");
}

/** Takes a place in today's limits, or explains which one is full. */
export async function reserveScan(network: string | null, host: string) {
  // There is no proxy in front of the local dev server to set an address.
  const local = !network && process.env.NODE_ENV === "development";
  const key = network ?? "unknown";
  return prisma.$transaction(async (tx) => {
    // Count and insert as one step across every web instance.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('guest-scan'))`;
    const createdAt = { gt: new Date(Date.now() - guestLifetime) };
    const [scans, attempts, site, all] = await Promise.all([
      tx.guestAttempt.count({
        where: { network: key, started: true, createdAt },
      }),
      tx.guestAttempt.count({ where: { network: key, createdAt } }),
      tx.guestAttempt.count({ where: { host, started: true, createdAt } }),
      tx.guestAttempt.count({ where: { started: true, createdAt } }),
    ]);
    if (!local && (scans >= perNetwork || attempts >= attemptsPerNetwork))
      return {
        error: "Your network has used today’s free scans.",
      };
    if (all >= perDay)
      return {
        error: "Today’s free scans are used up.",
      };
    if (!local && site >= perSite)
      return {
        error: "This site has had a lot of free scans today.",
      };
    const { id } = await tx.guestAttempt.create({
      data: { network: key, host, started: true },
      select: { id: true },
    });
    return { id };
  });
}

/** The page couldn't be opened, so nothing was scanned. */
export async function releaseScan(id: string) {
  await prisma.guestAttempt.updateMany({
    where: { id },
    data: { started: false },
  });
}
