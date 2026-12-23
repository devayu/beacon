import {
  appUrl, buildReport, emailDeliveries, isReportKind, nextScanTime, prisma, reportKinds,
  type Message, type Prisma,
} from "@beacon/db";
import { newToken, scopes, seal, vaultReady } from "@beacon/core/build/vault";
import { logger } from "@beacon/logger";

/** Sends what has gathered for each website as one message. */
export async function sendAlerts() {
  const due = await prisma.alertRule.findMany({ where: { nextDigestAt: { lte: new Date() } }, take: 50, select: { id: true } });
  for (const { id } of due)
    await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM alert_rule WHERE id = ${id} FOR UPDATE`;
      const rule = await tx.alertRule.findFirst({
        where: { id, nextDigestAt: { lte: new Date() } },
        include: { project: { select: { id: true, host: true, name: true, organizationId: true } } },
      });
      if (!rule) return;
      await tx.alertRule.update({ where: { id }, data: { pending: [], nextDigestAt: null } });
      const { project } = rule;
      const lines = rule.pending as Message["lines"];
      if (!lines.length || !project.organizationId) return;
      const message: Message = {
        title: `${project.name || project.host}: ${lines.length} ${lines.length === 1 ? "thing needs" : "things need"} your attention`,
        lines: lines.slice(0, 50),
        action: { label: "Open Beacon", url: `${appUrl()}/websites/${project.id}` },
      };
      if (lines.length > 50) message.lines.push({ text: `and ${lines.length - 50} more` });
      const slack = await tx.integration.findMany({
        where: { organizationId: project.organizationId, kind: "SLACK", enabled: true, OR: [{ projectId: null }, { projectId: project.id }] },
        select: { id: true },
      });
      const organizationId = project.organizationId;
      await tx.delivery.createMany({
        data: [
          ...emailDeliveries(organizationId, rule.emails, message),
          ...slack.map(({ id }) => ({ organizationId, kind: "integration", target: id, payload: message as unknown as Prisma.InputJsonObject })),
        ],
      });
    });
}

export async function sendScheduledReports() {
  const now = new Date();
  const due = await prisma.reportSchedule.findMany({ where: { nextAt: { lte: now } }, take: 10 });
  for (const schedule of due) {
    const monthly = schedule.frequency === "MONTHLY";
    // Moving the date first means a failure can't send the same report forever.
    const claimed = await prisma.reportSchedule.updateMany({
      where: { id: schedule.id, nextAt: schedule.nextAt },
      data: { nextAt: nextScanTime(monthly ? "0 8 1 * *" : "0 8 * * 1", now) },
    });
    if (!claimed.count || !isReportKind(schedule.kind)) continue;
    try {
      const from = new Date(now);
      if (monthly) from.setUTCMonth(from.getUTCMonth() - 1);
      else from.setUTCDate(from.getUTCDate() - 7);
      const data = await buildReport({ ...schedule, kind: schedule.kind, from, to: now });
      const name = data.websites.length === 1 ? data.websites[0]!.name : data.brand.name;
      const title = `${reportKinds[schedule.kind].name} for ${name}`;
      const share = newToken("rp_");
      const id = crypto.randomUUID();
      await prisma.$transaction([
        prisma.report.create({
          data: {
            id, organizationId: schedule.organizationId, projectId: schedule.projectId, kind: schedule.kind, title, from, to: now,
            data: data as unknown as Prisma.InputJsonObject, createdBy: "Schedule",
            shareHash: share.hash, shareToken: vaultReady() ? seal(share.token, scopes.share(id)) : null,
            shareExpiresAt: new Date(now.getTime() + 90 * 86_400_000),
          },
        }),
        prisma.delivery.createMany({
          data: emailDeliveries(schedule.organizationId, schedule.emails, {
            title,
            lines: [
              { text: data.score === null ? "No pages have been scanned yet." : `Health score ${data.score}, ${data.scoreLabel}.` },
              { text: `${data.added} found, ${data.resolved} resolved and ${data.reopened} came back since ${from.toISOString().slice(0, 10)}.` },
            ],
            action: { label: "Open the report", url: `${appUrl()}/share/${share.token}` },
          }),
        }),
      ]);
    } catch (error) {
      logger.error(`Could not send scheduled report ${schedule.id}`, error);
    }
  }
}

/** Removes scans past a workspace's own limit. The latest scan of each page
 * and pinned baselines stay, whatever their age. */
export async function removeOldScans() {
  const workspaces = await prisma.organization.findMany({ where: { retentionDays: { not: null } }, select: { id: true, retentionDays: true } });
  for (const { id, retentionDays } of workspaces) {
    const before = new Date(Date.now() - retentionDays! * 86_400_000);
    await prisma.$transaction(async (tx) => {
      const old = await tx.$queryRaw<{ id: string; screenshotUrl: string | null; thumbnailUrl: string | null; violationsScreenshotUrl: string | null }[]>`
        SELECT s.id, s."screenshotUrl", s."thumbnailUrl", s."violationsScreenshotUrl" FROM scan_job s
        JOIN route r ON r.id = s."routeId" JOIN project p ON p.id = r."projectId"
        WHERE p."organizationId" = ${id} AND s."createdAt" < ${before} AND s.settled
          AND s.id IS DISTINCT FROM r."baselineScanId"
          AND EXISTS (SELECT 1 FROM scan_job n WHERE n."routeId" = s."routeId" AND n.variant = s.variant
            AND n.status = 'COMPLETED' AND n."createdAt" > s."createdAt")
        LIMIT 200 FOR UPDATE OF s SKIP LOCKED`;
      const runs = await tx.journeyRun.findMany({
        where: { createdAt: { lt: before }, settled: true, journey: { project: { organizationId: id } } },
        take: 50,
        select: { id: true, checkpoints: { select: { screenshotUrl: true, thumbnailUrl: true } } },
      });
      const urls = [
        ...old.flatMap((scan) => [scan.screenshotUrl, scan.thumbnailUrl, scan.violationsScreenshotUrl]),
        ...runs.flatMap((run) => run.checkpoints.flatMap((item) => [item.screenshotUrl, item.thumbnailUrl])),
      ].filter((url): url is string => !!url);
      if (urls.length) await tx.pendingCaptureDeletion.createMany({ data: urls.map((url) => ({ url })), skipDuplicates: true });
      if (old.length) await tx.scanJob.deleteMany({ where: { id: { in: old.map((scan) => scan.id) } } });
      if (runs.length) await tx.journeyRun.deleteMany({ where: { id: { in: runs.map((run) => run.id) } } });
    });
  }
}
