import {
  announce, appUrl, endedStatuses, nextScanTime, prisma,
  type Issue, type IssueStatus, type Prisma,
} from "@beacon/db";
import {
  categoryFromTags, compareSignatures, defaultGate, evaluateGate, gateSchema, impacts, isStandard, pageScore,
  siteScore, standards, statusWhenFound, statusWhenGone, type Impact,
} from "@beacon/core";
import { elementSignatures, issueFingerprint } from "@beacon/core/build/vault";
import { logger } from "@beacon/logger";

type Tx = Prisma.TransactionClient;
type Node = { html?: string; target?: unknown };
type Finding = {
  ruleId: string; impact: Impact; help: string; description: string; helpUrl: string; tags: string[];
  count: number; elements: string[]; selector: string | null; html: string | null;
};
type Counts = Partial<Record<Impact, number>>;
export type ScanComparison = {
  previousId: string; previousScore: number | null;
  added: number; resolved: number; unchanged: number; newByImpact: Counts;
};

const maxElements = 300;
// Which standard was used decides what is covered, not which issue it is.
const seenAs = (variant: string) => variant.split("|").slice(0, 3).join("|");

function toFinding(
  rule: { ruleId: string; impact: Impact; help: string; description: string; helpUrl: string; tags: string[] },
  nodes: Node[],
): Finding {
  const target = [nodes[0]?.target].flat(4).filter(Boolean).join(" ");
  return {
    ruleId: rule.ruleId, impact: rule.impact, help: rule.help, description: rule.description, helpUrl: rule.helpUrl, tags: rule.tags,
    count: nodes.length,
    elements: elementSignatures(rule.ruleId, nodes),
    selector: target.slice(0, 1000) || null,
    html: nodes[0]?.html?.slice(0, 2000) || null,
  };
}

const priorityFor: Record<Impact, "URGENT" | "HIGH" | "MEDIUM" | "LOW"> = {
  CRITICAL: "URGENT", SERIOUS: "HIGH", MODERATE: "MEDIUM", MINOR: "LOW",
};

type Changes = { created: Issue[]; reopened: Issue[]; resolved: Issue[] };

/** Brings a place's issues in line with what a scan just saw there. */
async function syncIssues(
  tx: Tx,
  where: {
    projectId: string; routeId?: string; journeyId?: string;
    variant: string; at: Date; standard: string; disabledRules: string[]; scanId?: string; highPriority?: boolean;
  },
  places: { scope: string; place: string; findings: Finding[] }[],
  /** Not looked at this time, so nothing can be said about them. */
  skipped: string[] = [],
): Promise<Changes & { ids: Map<string, string> }> {
  const seen = seenAs(where.variant);
  const existing = await tx.issue.findMany({
    where: { projectId: where.projectId, routeId: where.routeId ?? null, journeyId: where.journeyId ?? null, variant: seen },
  });
  const byPrint = new Map(existing.map((issue) => [issue.fingerprint, issue]));
  const changes: Changes = { created: [], reopened: [], resolved: [] };
  const ids = new Map<string, string>();
  const found = new Set<string>();
  const event = (issueId: string, kind: string, body: string) =>
    tx.issueEvent.create({ data: { issueId, kind, body, actor: "Beacon", createdAt: where.at } });

  for (const { scope, place, findings } of places)
    for (const finding of findings) {
      const fingerprint = issueFingerprint(scope, seen, finding.ruleId);
      found.add(fingerprint);
      const known = byPrint.get(fingerprint);
      const { elements, ruleId, impact, help, description, helpUrl, tags, count, selector, html } = finding;
      const current = {
        place, impact, help, description, helpUrl, tags, category: categoryFromTags(tags), count, selector, html,
        lastSeenAt: where.at, lastScanId: where.scanId,
      };
      if (!known) {
        const order = ["LOW", "MEDIUM", "HIGH", "URGENT"] as const;
        const base = order.indexOf(priorityFor[impact]);
        const issue = await tx.issue.create({
          data: {
            ...current, ruleId, fingerprint, variant: seen, projectId: where.projectId, routeId: where.routeId, journeyId: where.journeyId,
            elements: elements.slice(0, maxElements), firstSeenAt: where.at,
            priority: order[Math.min(3, base + (where.highPriority ? 1 : 0))],
          },
        });
        await event(issue.id, "found", count === 1 ? "Found on 1 element" : `Found on ${count} elements`);
        ids.set(ruleId, issue.id);
        changes.created.push(issue);
        continue;
      }
      ids.set(ruleId, known.id);
      const old = new Set(known.elements);
      const fresh = elements.filter((element) => !old.has(element)).length;
      const status = statusWhenFound(known.status, { newElements: fresh > 0 });
      const dismissed = status === "ACCEPTED_RISK" || status === "FALSE_POSITIVE";
      const issue = await tx.issue.update({
        where: { id: known.id },
        data: {
          ...current,
          // A dismissal remembers every element it covered.
          elements: dismissed ? known.elements : elements.slice(0, maxElements),
          ...(status !== known.status
            ? { status, reason: null, resolvedAt: null, reopenedAt: where.at, reopenCount: { increment: 1 } }
            : {}),
        },
      });
      if (status !== known.status) {
        await event(
          issue.id, "reopened",
          known.status === "PENDING_VERIFICATION" ? "The fix was checked and the issue is still there"
            : known.status === "RESOLVED" ? "Found again after it was resolved"
              : `Found on ${fresh} new ${fresh === 1 ? "element" : "elements"}`,
        );
        changes.reopened.push(issue);
      }
    }

  const tags: string[] = [...standards[isStandard(where.standard) ? where.standard : "wcag22-aa"].tags, "best-practice"];
  for (const known of existing) {
    if (found.has(known.fingerprint) || known.status === "RESOLVED") continue;
    if (where.disabledRules.includes(known.ruleId)) continue;
    if (known.tags.length && !known.tags.some((tag) => tags.includes(tag))) continue;
    if (skipped.some((scope) => issueFingerprint(scope, seen, known.ruleId) === known.fingerprint)) continue;
    const status = statusWhenGone(known.status);
    if (status === known.status) continue;
    const issue = await tx.issue.update({ where: { id: known.id }, data: { status, resolvedAt: where.at } });
    await event(issue.id, "resolved", "No longer found by a new scan");
    changes.resolved.push(issue);
  }

  const tickets = [
    ...changes.resolved.map(({ id }) => ({ id, state: "closed" })),
    ...changes.reopened.map(({ id }) => ({ id, state: "open" })),
  ];
  if (tickets.length) await updateTickets(tx, tickets);
  return { ...changes, ids };
}

async function updateTickets(tx: Tx, changes: { id: string; state: string }[]) {
  const states = new Map(changes.map(({ id, state }) => [id, state]));
  const tickets = await tx.issueTicket.findMany({
    where: { issueId: { in: [...states.keys()] }, externalId: { not: null } },
    select: { id: true, issueId: true, closed: true, integration: { select: { organizationId: true } } },
  });
  const due = tickets.filter((ticket) => ticket.closed !== (states.get(ticket.issueId) === "closed"));
  if (due.length)
    await tx.delivery.createMany({
      data: due.map((ticket) => ({
        organizationId: ticket.integration.organizationId,
        kind: "ticket-state",
        target: ticket.id,
        payload: { state: states.get(ticket.issueId)! },
      })),
    });
}

type Alert = { text: string; url: string; impact?: Impact };

/** Alerts wait a moment, so a batch of scans arrives as one message. */
async function queueAlerts(tx: Tx, projectId: string, build: (rule: AlertSettings) => Alert[]) {
  const rule =
    (await tx.alertRule.findUnique({ where: { projectId } })) ??
    (await tx.alertRule.create({ data: { projectId } }));
  const alerts = build(rule);
  if (!alerts.length) return;
  const next =
    rule.frequency === "DAILY" ? nextScanTime("0 9 * * *")
      : rule.frequency === "WEEKLY" ? nextScanTime("0 9 * * 1")
        : new Date(Date.now() + 90_000);
  await tx.$executeRaw`
    UPDATE alert_rule SET pending = pending || ${JSON.stringify(alerts)}::jsonb,
      "nextDigestAt" = COALESCE("nextDigestAt", ${next}) WHERE id = ${rule.id}`;
}
type AlertSettings = { newCritical: boolean; regressions: boolean; scanFailures: boolean; scoreDrop: number | null; minScore: number | null };

function scoreAlerts(rule: AlertSettings, place: string, url: string, score: number, before: number | null): Alert[] {
  if (before === null) return [];
  if (rule.minScore !== null && score < rule.minScore && before >= rule.minScore)
    return [{ text: `${place} fell below your target of ${rule.minScore}. It scores ${score}, down from ${before}`, url }];
  if (rule.scoreDrop !== null && before - score >= rule.scoreDrop)
    return [{ text: `${place} dropped from ${before} to ${score}`, url }];
  return [];
}

const issueAlerts = (rule: AlertSettings, changes: Changes, place: string): Alert[] => [
  ...(rule.newCritical ? changes.created.filter((issue) => issue.impact === "CRITICAL") : []).map((issue) => ({
    text: `New: ${issue.help} on ${place}`, url: `${appUrl()}/issues/${issue.id}`, impact: issue.impact,
  })),
  ...(rule.regressions ? changes.reopened : []).map((issue) => ({
    text: `Came back: ${issue.help} on ${place}`, url: `${appUrl()}/issues/${issue.id}`, impact: issue.impact,
  })),
];

async function announceIssues(tx: Tx, where: { organizationId: string; projectId: string }, changes: Changes, page: string) {
  for (const [event, issues] of [
    ["issue.created", changes.created], ["issue.reopened", changes.reopened], ["issue.resolved", changes.resolved],
  ] as const)
    if (issues.length)
      await announce(tx, where, event, {
        page,
        issues: issues.map((issue) => ({
          id: issue.id, rule: issue.ruleId, impact: issue.impact.toLowerCase(), title: issue.help, status: issue.status,
          elements: issue.count, url: `${appUrl()}/issues/${issue.id}`,
        })),
      });
}

/** Leaves out scans of preview deployments, which say nothing about the live page. */
const live = { OR: [{ runId: null }, { run: { baseUrl: null } }] } satisfies Prisma.ScanJobWhereInput;

const scanSelect = {
  id: true, status: true, error: true, variant: true, viewport: true, standard: true, createdAt: true, completedAt: true, engineVersion: true, result: true,
  routeId: true, score: true, run: { select: { baseUrl: true } },
  violations: { select: { id: true, ruleId: true, impact: true, help: true, description: true, helpUrl: true, tags: true, nodes: true } },
  route: {
    select: {
      url: true, highPriority: true, projectId: true,
      project: { select: { host: true, organizationId: true, disabledRules: true } },
    },
  },
} satisfies Prisma.ScanJobSelect;
type Scan = Prisma.ScanJobGetPayload<{ select: typeof scanSelect }>;

function findingsOf(scan: Scan) {
  const tagsByRule = (scan.result as { tagsByRule?: Record<string, string[]> } | null)?.tagsByRule ?? {};
  return scan.violations.map((violation) =>
    toFinding(
      { ...violation, tags: violation.tags.length ? violation.tags : (tagsByRule[violation.ruleId] ?? []) },
      violation.nodes as Node[],
    ),
  );
}

/** Element by element, so the same rule failing somewhere new still shows. */
function compareFindings(before: Finding[], after: Finding[], disabled: string[]) {
  const old = before.filter((finding) => !disabled.includes(finding.ruleId)).flatMap((finding) => finding.elements);
  const known = new Set(old);
  const newByImpact: Counts = {};
  for (const finding of after) {
    const fresh = finding.elements.filter((element) => !known.has(element)).length;
    if (fresh) newByImpact[finding.impact] = (newByImpact[finding.impact] ?? 0) + fresh;
  }
  return { ...compareSignatures(old, after.flatMap((finding) => finding.elements)), newByImpact };
}

async function settleScan(id: string) {
  await prisma.$transaction(
    async (tx) => {
      // Claiming the row first keeps a second worker from counting it twice.
      const claimed = await tx.scanJob.updateMany({ where: { id, settled: false }, data: { settled: true } });
      if (!claimed.count) return;
      const scan = await tx.scanJob.findUniqueOrThrow({ where: { id }, select: scanSelect });
      const { project, projectId } = scan.route;
      const organizationId = project?.organizationId;
      const path = new URL(scan.route.url).pathname;
      const report = `${appUrl()}/routes/${scan.routeId}?scan=${scan.id}`;
      // Scans from before issues existed only fill in the history.
      const legacy = !scan.engineVersion;
      const preview = !!scan.run?.baseUrl;

      if (scan.status !== "COMPLETED") {
        if (!projectId || !organizationId || scan.status === "CANCELLED") return;
        if (Date.now() - scan.createdAt.getTime() > 24 * 60 * 60_000) return;
        await announce(tx, { organizationId, projectId }, "scan.failed", {
          scan: scan.id, page: scan.route.url, viewport: scan.viewport, status: scan.status.toLowerCase(), error: scan.error,
        });
        if (preview) return;
        await queueAlerts(tx, projectId, (rule) =>
          rule.scanFailures ? [{ text: `${project!.host}${path} couldn’t be scanned. ${scan.error ?? ""}`.trim(), url: report }] : [],
        );
        return;
      }

      const findings = findingsOf(scan);
      const score = pageScore(findings);
      if (!projectId || !organizationId) {
        await tx.scanJob.update({ where: { id }, data: { score } });
        return;
      }
      const same = { routeId: scan.routeId, variant: scan.variant, status: "COMPLETED" as const, id: { not: scan.id }, ...live };
      const previous = await tx.scanJob.findFirst({
        where: { ...same, createdAt: { lt: scan.createdAt } },
        orderBy: { createdAt: "desc" },
        select: scanSelect,
      });
      const comparison: ScanComparison | null = previous && {
        previousId: previous.id,
        previousScore: previous.score ?? pageScore(findingsOf(previous)),
        ...compareFindings(findingsOf(previous), findings, project!.disabledRules),
      };
      await tx.scanJob.update({ where: { id }, data: { score, ...(comparison ? { comparison } : {}) } });

      const where = { organizationId, projectId };
      const completed = () =>
        announce(tx, where, "scan.completed", {
          scan: scan.id, page: scan.route.url, viewport: scan.viewport, standard: scan.standard, score, url: report,
          findings: Object.fromEntries(impacts.map((impact) => [impact.toLowerCase(), findings.filter((f) => f.impact === impact).length])),
        });
      // Problems on a preview belong to its pull request until they ship.
      if (preview) return completed();

      // An older scan that finishes late mustn't undo what a newer one saw.
      if (await tx.scanJob.findFirst({ where: { ...same, settled: true, createdAt: { gt: scan.createdAt } }, select: { id: true } }))
        return;
      const changes = await syncIssues(
        tx,
        {
          projectId, routeId: scan.routeId, variant: scan.variant, at: scan.completedAt ?? scan.createdAt, standard: scan.standard,
          disabledRules: project!.disabledRules, scanId: scan.id, highPriority: scan.route.highPriority,
        },
        [{ scope: `route:${scan.routeId}`, place: path, findings }],
      );
      for (const violation of scan.violations) {
        const finding = findings.find((item) => item.ruleId === violation.ruleId)!;
        await tx.accessibilityViolation.update({
          where: { id: violation.id },
          data: { issueId: changes.ids.get(violation.ruleId), tags: finding.tags },
        });
      }
      if (legacy) return;
      await completed();
      await announceIssues(tx, where, changes, scan.route.url);
      if (!previous) return;
      const place = project!.host + path;
      await queueAlerts(tx, projectId, (rule) => [
        ...issueAlerts(rule, changes, place),
        ...scoreAlerts(rule, place, report, score, comparison!.previousScore),
      ]);
    },
    { timeout: 30_000 },
  );
}

type CheckpointFinding = Omit<Finding, "elements" | "count" | "selector" | "html"> & { count: number; elements: string[]; nodes: Node[] };
export const checkpointFinding = (
  rule: { ruleId: string; impact: Impact; help: string; description: string; helpUrl: string; tags: string[] },
  nodes: Node[],
): CheckpointFinding => {
  const { count, elements } = toFinding(rule, nodes);
  return { ...rule, count, elements, nodes: nodes.slice(0, 20) };
};

async function settleJourney(id: string) {
  await prisma.$transaction(
    async (tx) => {
      const claimed = await tx.journeyRun.updateMany({ where: { id, settled: false }, data: { settled: true } });
      if (!claimed.count) return;
      const run = await tx.journeyRun.findUniqueOrThrow({
        where: { id },
        include: {
          checkpoints: { orderBy: { position: "asc" } },
          journey: { include: { project: { select: { id: true, organizationId: true, host: true, standard: true, disabledRules: true } } } },
        },
      });
      const { journey } = run;
      const { organizationId } = journey.project;
      if (!organizationId || run.status === "CANCELLED") return;
      const link = `${appUrl()}/websites/${journey.projectId}/journeys/${journey.id}?run=${run.id}`;
      if (run.status !== "COMPLETED") {
        await queueAlerts(tx, journey.projectId, (rule) =>
          rule.scanFailures ? [{ text: `The “${journey.name}” journey stopped. ${run.error ?? ""}`.trim(), url: link }] : [],
        );
        return;
      }
      const newer = await tx.journeyRun.findFirst({
        where: { journeyId: journey.id, settled: true, status: "COMPLETED", createdAt: { gt: run.createdAt } },
        select: { id: true },
      });
      if (newer) return;
      const previous = await tx.journeyRun.findFirst({
        where: { journeyId: journey.id, status: "COMPLETED", createdAt: { lt: run.createdAt } },
        orderBy: { createdAt: "desc" },
        select: { score: true },
      });
      const reached = new Set(run.checkpoints.map((checkpoint) => checkpoint.stepId));
      const steps = run.steps as { id: string; action: string }[];
      const scope = (stepId: string) => `journey:${journey.id}:${stepId}`;
      const changes = await syncIssues(
        tx,
        {
          projectId: journey.projectId, journeyId: journey.id, at: run.completedAt ?? run.createdAt, standard: journey.project.standard,
          variant: [journey.viewport, journey.environmentId ?? "", journey.profileId ?? ""].join("|"), disabledRules: journey.project.disabledRules,
        },
        run.checkpoints.map((checkpoint) => ({
          scope: scope(checkpoint.stepId),
          place: `${journey.name}: ${checkpoint.label}`,
          findings: (checkpoint.findings as unknown as CheckpointFinding[]).map(({ nodes, ...finding }) => ({
            ...finding,
            selector: [nodes[0]?.target].flat(4).filter(Boolean).join(" ").slice(0, 1000) || null,
            html: nodes[0]?.html?.slice(0, 2000) || null,
          })),
        })),
        steps.filter((step) => step.action === "scan" && !reached.has(step.id)).map((step) => scope(step.id)),
      );
      await announceIssues(tx, { organizationId, projectId: journey.projectId }, changes, journey.name);
      if (!previous) return;
      const place = `the “${journey.name}” journey`;
      await queueAlerts(tx, journey.projectId, (rule) => [
        ...issueAlerts(rule, changes, place),
        ...(run.score === null ? [] : scoreAlerts(rule, `The “${journey.name}” journey`, link, run.score, previous.score)),
      ]);
    },
    { timeout: 30_000 },
  );
}

/** Turns a finished group of scans into one pass or fail. */
async function finishRun(id: string) {
  const run = await prisma.scanRun.findUniqueOrThrow({
    where: { id },
    include: {
      project: { select: { organizationId: true, host: true, gate: true, disabledRules: true } },
      scans: { select: { ...scanSelect, settled: true, paused: true, comparison: true, route: { select: { ...scanSelect.route.select, baselineScanId: true } } } },
    },
  });
  if (!run.scans.every((scan) => scan.settled)) {
    // Nobody is waiting for CI after an hour.
    if (Date.now() - run.createdAt.getTime() > 60 * 60_000)
      await prisma.scanJob.updateMany({
        where: { runId: id, status: { notIn: endedStatuses } },
        data: { status: "FAILED", error: "The scan didn’t finish within an hour.", paused: false, dispatchPending: false, revision: { increment: 1 } },
      });
    return;
  }
  const added: Counts = {};
  const pages: Prisma.InputJsonObject[] = [];
  for (const scan of run.scans) {
    const completed = scan.status === "COMPLETED";
    let compared: { newByImpact: Counts; previousId: string } | null = null;
    if (completed) {
      const pinned = scan.route.baselineScanId;
      const completedScan = { routeId: scan.routeId, viewport: scan.viewport, status: "COMPLETED" as const, id: { not: scan.id } };
      // Pushing again mustn't turn a failed result into the new normal.
      const accepted = { OR: [{ runId: null }, { run: { passed: true, baseUrl: null } }] };
      // A preview has no history of its own, so it is held to the live page.
      const baseline =
        (pinned && (await prisma.scanJob.findFirst({ where: { ...completedScan, id: pinned }, select: scanSelect }))) ||
        (await prisma.scanJob.findFirst({
          where: { ...completedScan, variant: scan.variant, createdAt: { lt: scan.createdAt }, ...accepted },
          orderBy: { createdAt: "desc" },
          select: scanSelect,
        })) ||
        (await prisma.scanJob.findFirst({
          where: { ...completedScan, standard: scan.standard, createdAt: { lt: scan.createdAt }, ...accepted },
          orderBy: { createdAt: "desc" },
          select: scanSelect,
        }));
      if (baseline)
        compared = { previousId: baseline.id, ...compareFindings(findingsOf(baseline), findingsOf(scan), run.project.disabledRules) };
    }
    for (const impact of impacts) if (compared?.newByImpact[impact]) added[impact] = (added[impact] ?? 0) + compared.newByImpact[impact]!;
    pages.push({
      scan: scan.id, url: scan.route.url, viewport: scan.viewport, status: scan.status, score: scan.score, error: scan.error,
      baseline: compared?.previousId ?? null, added: compared?.newByImpact ?? {}, report: `${appUrl()}/routes/${scan.routeId}?scan=${scan.id}`,
    });
  }
  const policy = gateSchema.safeParse(run.policy ?? run.project.gate ?? {}).data ?? defaultGate;
  const score = siteScore(run.scans.map((scan) => ({ score: scan.score, high: scan.route.highPriority })));
  const gate = evaluateGate(policy, { added, score, incomplete: run.scans.filter((scan) => scan.status !== "COMPLETED").length });
  await prisma.$transaction(async (tx) => {
    const claimed = await tx.scanRun.updateMany({
      where: { id, finishedAt: null },
      data: { finishedAt: new Date(), passed: gate.passed, result: { score, added, reasons: gate.reasons, pages } },
    });
    const { organizationId } = run.project;
    if (!claimed.count || !organizationId) return;
    await announce(tx, { organizationId, projectId: run.projectId }, "run.finished", {
      run: id, passed: gate.passed, score, added, reasons: gate.reasons, commit: run.commit, ref: run.ref,
    });
    if (!run.commit) return;
    const hosts = await tx.integration.findMany({
      where: { organizationId, enabled: true, kind: { in: ["GITHUB", "GITLAB"] }, OR: [{ projectId: run.projectId }, { projectId: null }] },
      orderBy: { projectId: { sort: "asc", nulls: "last" } },
      take: 1,
      select: { id: true },
    });
    if (hosts.length)
      await tx.delivery.create({
        data: {
          organizationId, kind: "commit-status", target: hosts[0]!.id,
          payload: {
            commit: run.commit, passed: gate.passed,
            description: gate.passed ? `Health score ${score ?? "–"}. Nothing new that breaks your rules.` : gate.reasons.join(". "),
            url: `${appUrl()}/websites/${run.projectId}/scans?run=${id}`,
          },
        },
      });
  });
}

const failures = new Map<string, number>();

/** Works through scans in the order they were taken, so history reads right. */
export async function settleFinished() {
  const [scans, journeys] = await Promise.all([
    prisma.scanJob.findMany({
      where: { settled: false, status: { in: endedStatuses } },
      orderBy: { createdAt: "asc" }, take: 50, select: { id: true },
    }),
    prisma.journeyRun.findMany({
      where: { settled: false, status: { in: endedStatuses } },
      orderBy: { createdAt: "asc" }, take: 20, select: { id: true },
    }),
  ]);
  const settle = async (id: string, run: (id: string) => Promise<void>, giveUp: () => Promise<unknown>) => {
    try {
      await run(id);
      failures.delete(id);
    } catch (error) {
      logger.error(`Could not record the result of ${id}`, error);
      const count = (failures.get(id) ?? 0) + 1;
      failures.set(id, count);
      // One unreadable result mustn't hold up the rest for good.
      if (count >= 5) await giveUp().catch(() => undefined);
    }
  };
  for (const { id } of scans)
    await settle(id, settleScan, () => prisma.scanJob.update({ where: { id }, data: { settled: true } }));
  for (const { id } of journeys)
    await settle(id, settleJourney, () => prisma.journeyRun.update({ where: { id }, data: { settled: true } }));
  const runs = await prisma.scanRun.findMany({ where: { finishedAt: null }, orderBy: { createdAt: "asc" }, take: 20, select: { id: true } });
  for (const { id } of runs) await finishRun(id).catch((error) => logger.error(`Could not finish run ${id}`, error));
}
