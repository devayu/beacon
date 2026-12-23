import type { Locator } from "playwright";
import { prisma, type Prisma } from "@beacon/db";
import { matchesPath, pageScore, replayedRuns, stepsSchema, type Impact } from "@beacon/core";
import { BlockedError, type ScanOptions, type ScreenshotPaths } from "../types";
import type { AccessibilityScanner } from "../services/scanner";
import { runStep, stepElement } from "../services/run-steps";
import { JourneyFrames } from "../services/journey-frames";
import { environmentVariables, siteOptions, standardTags, viewportOptions, type SessionKeeper } from "../services/site-access";
import { checkpointFinding } from "./settle";

type Captures = Partial<Record<"original" | "thumbnail" | "violations", string>>;
type Entry = { id: string; state: "ok" | "skipped" | "failed"; ms: number; url: string; error?: string };
const longest = 5 * 60_000;

class Cancelled extends Error {}

/** Plays a journey's saved steps and checks the page wherever it says to. */
export async function runJourney(
  runId: string,
  scanner: AccessibilityScanner,
  sessions: SessionKeeper,
  store: (paths: ScreenshotPaths) => Promise<Captures>,
  inMemoryScreenshots: boolean,
) {
  const where = { id: runId, status: { in: ["PENDING", "SCANNING"] as ("PENDING" | "SCANNING")[] } };
  if (!(await prisma.journeyRun.updateMany({ where, data: { status: "SCANNING", log: [] } })).count) return;
  // A worker that stopped halfway leaves checkpoints behind.
  await dropCheckpoints(runId);
  await prisma.journeyFrame.deleteMany({ where: { runId } });
  const run = await prisma.journeyRun.findUniqueOrThrow({
    where: { id: runId },
    include: { journey: { include: { project: true, environment: true, profile: { select: { loginPath: true } } } } },
  });
  const { journey } = run;
  const { project, environment: env } = journey;
  const log: Entry[] = [];
  const scores: number[] = [];
  const save = async (data: Prisma.JourneyRunUpdateManyMutationInput) => {
    if (!(await prisma.journeyRun.updateMany({ where, data })).count) throw new Cancelled();
  };

  try {
    const steps = stepsSchema.parse(run.steps);
    const storageState = journey.profileId ? await sessions.session(journey.profileId) : undefined;
    const baseUrl = env?.baseUrl ?? new URL(journey.startUrl).origin;
    const site = siteOptions(env, { host: project.host, baseUrl, loginPath: journey.profile?.loginPath, signedIn: !!storageState });
    const options: ScanOptions = {
      ...viewportOptions(journey.viewport),
      ...site,
      storageState,
      // Switching themes halfway could close whatever the last step opened.
      colorScheme: "light",
      tags: standardTags(project.standard),
      disableRules: project.disabledRules,
      excludeSelectors: project.excludeSelectors,
      highlightViolations: false,
      inMemoryScreenshots,
    };
    const start = new URL(journey.startUrl);
    const { context, page } = await scanner.browserManager.createContext(options);
    page.setDefaultTimeout(10_000);
    const frames = new JourneyFrames(page, runId, site.maskSelectors);
    let current = 0;
    const stepContext = {
      baseUrl, approved: site.site!.approved, variables: environmentVariables(env),
      beforeClick: (element: Locator) => frames.take(current, element, true),
    };
    const deadline = Date.now() + longest;
    try {
      await scanner.browserManager.setupPage(page, context, new URL(start.pathname + start.search, baseUrl).href, options);
      for (const [position, step] of steps.entries()) {
        if (Date.now() > deadline) throw new Error("The journey took longer than 5 minutes.");
        const began = Date.now();
        current = position;
        const entry = (state: Entry["state"], error?: string) =>
          log.push({ id: step.id, state, ms: Date.now() - began, url: page.url(), error });
        try {
          if (step.action === "fill") frames.hide(step, stepContext.variables);
          const state = await runStep(page, step, stepContext);
          if (state === "ok")
            await frames.take(position, step.action === "click" ? undefined : stepElement(page, step));
          const loginPath = journey.profile?.loginPath;
          if (loginPath && storageState && matchesPath(new URL(page.url()).pathname, loginPath))
            throw new BlockedError("The site sent Beacon back to its sign-in screen.");
          if (state === "ok" && step.action === "scan") {
            await scanner.browserManager.waitForPageSettle(page);
            const result = await scanner.scanOpenPage(page, page.url(), runId, options);
            const captures = await store(result.screenshotPaths ?? {});
            const findings = result.violations.map((violation) =>
              checkpointFinding(
                {
                  ruleId: violation.id, impact: violation.impact.toUpperCase() as Impact, help: violation.help,
                  description: violation.description, helpUrl: violation.helpUrl, tags: violation.tags ?? [],
                },
                violation.nodes,
              ),
            );
            const score = pageScore(findings);
            scores.push(score);
            const saved = await prisma.journeyCheckpoint
              .create({
                data: {
                  runId, stepId: step.id, position,
                  label: step.label || result.testEnvironment.pageTitle || new URL(page.url()).pathname,
                  url: withoutSecrets(page.url(), stepContext.variables), score, findings: findings as unknown as Prisma.InputJsonArray,
                  screenshotUrl: captures.original, thumbnailUrl: captures.thumbnail,
                },
              })
              .catch(() => null);
            // The journey was deleted while this ran.
            if (!saved) {
              await forgetCaptures([captures.original, captures.thumbnail]);
              throw new Cancelled();
            }
          }
          entry(state);
        } catch (error) {
          if (!(error instanceof Cancelled)) {
            entry("failed", error instanceof Error ? error.message : "Step failed");
            await frames.take(position, stepElement(page, step));
          }
          throw error;
        } finally {
          await save({ log: log.map((item) => ({ ...item, url: withoutSecrets(item.url, stepContext.variables) })) });
        }
      }
    } finally {
      await scanner.browserManager.closeContext(context);
    }
    await forgetOldFrames(run.journeyId);
    await save({
      status: "COMPLETED",
      completedAt: new Date(),
      score: scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null,
    });
  } catch (error) {
    if (error instanceof Cancelled) return;
    await prisma.journeyRun.updateMany({
      where,
      data: {
        status: error instanceof BlockedError ? error.status : "FAILED",
        error: error instanceof Error ? error.message.slice(0, 500) : "The journey failed.",
        completedAt: new Date(),
      },
    });
  }
}

/** Reset links carry tokens in the query, and forms put what was typed there. */
function withoutSecrets(value: string, variables: Record<string, string>) {
  const url = new URL(value);
  const typed = new Set(Object.values(variables));
  for (const [key, content] of [...url.searchParams])
    if (typed.has(content) || /token|code|key|secret|session|password|sig/i.test(key)) url.searchParams.set(key, "hidden");
  return url.href;
}

async function forgetCaptures(urls: (string | null | undefined)[]) {
  const data = urls.filter((url): url is string => !!url).map((url) => ({ url }));
  if (data.length) await prisma.pendingCaptureDeletion.createMany({ data, skipDuplicates: true });
}

/** The newest runs can be replayed. Older ones keep their results. */
async function forgetOldFrames(journeyId: string) {
  const recent = await prisma.journeyRun.findMany({
    where: { journeyId }, orderBy: { createdAt: "desc" }, take: replayedRuns, select: { id: true },
  });
  await prisma.journeyFrame.deleteMany({ where: { run: { journeyId }, runId: { notIn: recent.map((run) => run.id) } } });
}

async function dropCheckpoints(runId: string) {
  const old = await prisma.journeyCheckpoint.findMany({ where: { runId }, select: { screenshotUrl: true, thumbnailUrl: true } });
  if (!old.length) return;
  await forgetCaptures(old.flatMap((item) => [item.screenshotUrl, item.thumbnailUrl]));
  await prisma.journeyCheckpoint.deleteMany({ where: { runId } });
}
