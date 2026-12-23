import { z } from "zod";
import { gateOverrideSchema, gateSchema, hostAllowed } from "@beacon/core";
import { appUrl, prisma, queueScans, scanPlanSelect } from "@beacon/db";
import { problem, withKey } from "@/lib/api";

const text = (max: number) => z.string().trim().min(1).max(max);
const body = z.strictObject({
  /** Id or host. Can be left out when the key or workspace has one website. */
  website: text(300).optional(),
  /** Paths or addresses. Every active page when left out. */
  pages: z.array(text(2000)).min(1).max(200).optional(),
  environment: text(100).optional(),
  baseUrl: z.url({ protocol: /^https?$/ }).max(500).optional(),
  label: text(120).optional(),
  commit: z.string().regex(/^[0-9a-f]{7,64}$/i, "must be a commit SHA").optional(),
  ref: text(250).optional(),
  deploy: z.boolean().optional(),
  policy: gateOverrideSchema.optional(),
});

const perMinute = 20;

export const POST = withKey(async ({ key, organization, limits, projectWhere }, request) => {
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    const issue = parsed.error.issues[0]!;
    return problem(400, `${issue.path.join(".") || "Body"}: ${issue.message}`);
  }
  const input = parsed.data;
  const matches = await prisma.project.findMany({
    where: { AND: [projectWhere, input.website ? { OR: [{ id: input.website }, { host: input.website.toLowerCase() }] } : {}] },
    take: 2, include: { environments: true },
  });
  if (!matches.length) return problem(404, "Website not found, or this key can’t reach it.");
  if (matches.length > 1) return problem(400, "website: name the website to scan. /api/v1/websites lists them.");
  const project = matches[0]!;

  const base = input.baseUrl ? new URL(input.baseUrl) : null;
  if (base && (base.username || base.password)) return problem(400, "baseUrl: leave out the username and password.");
  const reaches = (env: (typeof project.environments)[number]) =>
    !base || new URL(env.baseUrl).host === base.host || hostAllowed(base.host, env.approvedDomains) || hostAllowed(base.hostname, env.approvedDomains);
  const environment = input.environment
    ? project.environments.find((env) => env.id === input.environment || env.name.toLowerCase() === input.environment!.toLowerCase())
    : base ? project.environments.find(reaches) : undefined;
  if (input.environment && !environment) return problem(404, `This website has no environment called ${input.environment}.`);
  // A leaked key must not be able to point Beacon, and its saved sign-ins, at any server.
  if (base && !(environment && reaches(environment)))
    return problem(403, `${base.host} isn’t an approved domain. Add it to one of the website’s environments first.`);

  const all = await prisma.route.findMany({
    where: { projectId: project.id, status: input.pages ? { not: "ARCHIVED" } : "ACTIVE" },
    select: { ...scanPlanSelect, url: true },
  });
  const path = (url: string) => {
    const { pathname, search } = new URL(url, "https://" + project.host);
    return (pathname.replace(/\/+$/, "") || "/") + search;
  };
  let routes = all;
  if (input.pages) {
    const wanted = new Set<string>();
    for (const page of input.pages) {
      if (!URL.canParse(page, "https://" + project.host)) return problem(400, `pages: ${page} isn’t a path or address.`);
      wanted.add(path(page));
    }
    routes = all.filter((route) => wanted.has(path(route.url)));
    // Skipping one quietly would let CI pass a page nobody checked.
    const missing = [...wanted].filter((page) => !routes.some((route) => path(route.url) === page));
    if (missing.length) return problem(404, `Not added to Beacon: ${missing.slice(0, 5).join(", ")}`);
  }
  if (!routes.length) return problem(400, "This website has no active pages to scan.");

  const result = await prisma.$transaction(async (tx) => {
    // One request at a time per workspace, so limits hold under load.
    await tx.$queryRaw`SELECT id FROM organization WHERE id = ${organization.id} FOR UPDATE`;
    const recent = await tx.scanRun.count({
      where: { project: { organizationId: organization.id }, trigger: { in: ["API", "DEPLOY"] }, createdAt: { gte: new Date(Date.now() - 60_000) } },
    });
    if (recent >= perMinute) return "busy" as const;
    const trigger = input.deploy ? "DEPLOY" : "API";
    const run = await tx.scanRun.create({
      data: {
        projectId: project.id, trigger, label: input.label, commit: input.commit, ref: input.ref,
        baseUrl: base?.origin,
        policy: input.policy ? gateSchema.parse({ ...gateSchema.safeParse(project.gate ?? {}).data, ...input.policy }) : undefined,
      },
    });
    const scans = await queueScans(tx, routes, { userId: null, trigger, runId: run.id, environmentId: environment?.id, preview: !!base });
    if (limits.ci !== null) {
      const month = new Date();
      month.setUTCDate(1);
      month.setUTCHours(0, 0, 0, 0);
      const used = await tx.scanJob.count({
        where: { route: { project: { organizationId: organization.id } }, trigger: { in: ["API", "DEPLOY"] }, createdAt: { gte: month } },
      });
      if (used > limits.ci) throw new OverLimit();
    }
    await tx.auditEvent.create({
      data: {
        organizationId: organization.id, projectId: project.id, actor: `API key ${key.name}`, action: "Started scans",
        target: `${routes.length} ${routes.length === 1 ? "page" : "pages"} on ${base?.host ?? project.host}`,
      },
    });
    return { id: run.id, scans };
  }).catch((error: unknown) => {
    if (error instanceof OverLimit) return "limit" as const;
    throw error;
  });
  if (result === "busy") return problem(429, `At most ${perMinute} runs a minute. Try again shortly.`, { "Retry-After": "60" });
  if (result === "limit") return problem(402, `The ${limits.name} plan includes ${limits.ci} API scans a month.`);
  return Response.json(
    {
      id: result.id, status: "running", scans: result.scans.map(({ id, viewport }) => ({ id, viewport })),
      status_url: `${appUrl()}/api/v1/runs/${result.id}`, link: `${appUrl()}/websites/${project.id}/scans?run=${result.id}`,
    },
    { status: 202 },
  );
}, { write: true });

class OverLimit extends Error {}
