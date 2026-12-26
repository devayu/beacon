import "server-only";
import { limitsFor } from "@beacon/core";
import { hashToken } from "@beacon/core/build/vault";
import { prisma, type ApiKey, type Organization, type Prisma } from "@beacon/db";
import { logger } from "@beacon/logger";
import { billingReady } from "./billing";

export type Caller = {
  key: ApiKey;
  organization: Organization;
  limits: ReturnType<typeof limitsFor>;
  /** The websites this key can reach. */
  projectWhere: Prisma.ProjectWhereInput;
};

export const problem = (status: number, error: string, headers?: Record<string, string>) =>
  Response.json({ error }, { status, headers });

/** Runs an API route for a valid key, and turns anything unexpected into JSON. */
export function withKey<Context>(
  handler: (caller: Caller, request: Request, context: Context) => Promise<Response>,
  options: { write?: boolean } = {},
) {
  return async (request: Request, context: Context) => {
    const token = request.headers.get("authorization")?.match(/^Bearer (bcn_\S{10,200})$/i)?.[1];
    const key = token && (await prisma.apiKey.findUnique({ where: { hash: hashToken(token) }, include: { organization: true } }));
    if (!key) return problem(401, "Send a valid API key in the Authorization header: Bearer bcn_…", { "WWW-Authenticate": "Bearer" });
    if (options.write && key.readOnly) return problem(403, "This key can only read results.");
    if (!key.lastUsedAt || Date.now() - key.lastUsedAt.getTime() > 60_000)
      await prisma.apiKey.updateMany({ where: { id: key.id }, data: { lastUsedAt: new Date() } });
    const { organization } = key;
    try {
      return await handler(
        {
          key, organization, limits: limitsFor(organization.plan, billingReady),
          projectWhere: { organizationId: organization.id, archivedAt: null, ...(key.projectId ? { id: key.projectId } : {}) },
        },
        request, context,
      );
    } catch (error) {
      logger.error("API request failed", error);
      return problem(500, "Something went wrong. Try again in a minute.");
    }
  };
}

export function pageOf(request: Request, size: number) {
  const params = new URL(request.url).searchParams;
  const page = Math.max(1, Math.min(10_000, Math.floor(Number(params.get("page"))) || 1));
  return { params, page, skip: (page - 1) * size, take: size };
}
