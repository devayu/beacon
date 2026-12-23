import { Job, Worker, Queue, UnrecoverableError } from "bullmq";
import { config } from "../config";
import { createRedisConnection, Redis, setCache } from "@beacon/redis";
import { logger } from "@beacon/logger";
import { ScanJobData, ScanJobResult, JobProgress } from "../types/job";
import { AccessibilityScanner } from "../services/scanner";
import {
  BufferScreenshotUpload,
  getUploadThingStorage,
} from "../services/uploadthing-storage";
import { prisma, checkRun, runWhere } from "@beacon/db";
import { planScan, SessionKeeper } from "../services/site-access";
import { BlockedError, type ScreenshotPaths } from "../types";
import { runJourney } from "./journeys";

export class ScanWorker {
  private worker: Worker<ScanJobData, ScanJobResult>;
  private scanner: AccessibilityScanner;
  private sessions: SessionKeeper;
  private workerConnection: Redis;
  private aiQueueConnection: Redis;
  private aiQueue: Queue;
  private uploadStorage = config.storage.uploadthingSecret
    ? getUploadThingStorage()
    : null;

  constructor() {
    this.scanner = new AccessibilityScanner();
    this.sessions = new SessionKeeper(this.scanner.browserManager);

    // BullMQ Workers use blocking Redis commands; keep Worker and Queue connections isolated.
    this.workerConnection = createRedisConnection(config.redis);
    this.aiQueueConnection = createRedisConnection(config.redis);

    this.aiQueue = new Queue(config.redis.aiQueueId, {
      connection: this.aiQueueConnection,
      defaultJobOptions: {
        removeOnComplete: 10,
        removeOnFail: 50,
        attempts: 3,
        backoff: {
          type: "exponential",
          delay: 2000,
        },
      },
    });

    this.worker = new Worker<ScanJobData, ScanJobResult>(
      config.redis.queueId,
      this.processJob.bind(this),
      {
        connection: this.workerConnection,
        concurrency: config.worker.concurrency,
      },
    );

    this.setupEventListeners();
    logger.info(
      `Scan worker started and listening (concurrency=${config.worker.concurrency})...`,
    );
  }

  private setupEventListeners(): void {
    this.worker.on("completed", (job) => {
      logger.info(`Worker completed job ${job.id}`);
    });

    this.worker.on("failed", (job, error) => {
      logger.error(`Worker failed job ${job?.id}:`, error);
    });

    this.worker.on("error", (error) => {
      logger.error("Worker error:", error);
    });

    this.worker.on("stalled", (jobId) => {
      logger.warn(`Job ${jobId} stalled`);
    });
  }

  private async updateProgress(
    job: Job<ScanJobData, ScanJobResult>,
    progress: JobProgress,
  ): Promise<void> {
    try {
      await Promise.all([
        job.updateProgress(progress),
        job.data.statusId
          ? setCache(job.data.statusId, progress, 7200)
          : Promise.resolve(),
      ]);

      logger.debug(
        `Job ${job.id} progress: ${progress.step} (${progress.progress}%)`,
      );
    } catch (error) {
      logger.warn(`Failed to update progress for job ${job.id}:`, error);
    }
  }

  /** Saves captures where this stack keeps them and returns their addresses. */
  private async storeCaptures(paths: ScreenshotPaths) {
    const urls: Partial<Record<keyof ScreenshotPaths, string>> = {};
    const kinds = ["original", "thumbnail", "violations"] as const;
    if (!this.uploadStorage) {
      for (const kind of kinds) if (paths[kind]) urls[kind] = `/api/screenshots/${paths[kind].name}`;
      return urls;
    }
    const uploads: BufferScreenshotUpload[] = [];
    for (const type of kinds) {
      const asset = paths[type];
      if (asset?.buffer) uploads.push({ buffer: asset.buffer, fileName: asset.name, type });
    }
    if (!uploads.length) return urls;
    return this.uploadStorage.uploadScreenshotBuffers(uploads).catch((error) => {
      logger.error("Failed to upload screenshots", error);
      return urls;
    });
  }

  private async processJob(
    job: Job<ScanJobData, ScanJobResult>,
  ): Promise<ScanJobResult> {
    const startTime = Date.now();
    if (job.name === "check-profile" || job.name === "run-journey") {
      const id = job.data.jobDbId;
      if (job.name === "check-profile") await this.sessions.check(id);
      else
        await runJourney(id, this.scanner, this.sessions, (paths) => this.storeCaptures(paths), Boolean(this.uploadStorage));
      return {
        success: true,
        metadata: { processingTime: Date.now() - startTime, timestamp: new Date().toISOString(), workerVersion: "1.2.0" },
      };
    }
    const { url, options = {}, jobDbId, revision = 0, statusId } = job.data;
    const where = runWhere(jobDbId, revision);
    const checkpoint = () => checkRun(jobDbId, revision);
    const done = (success = true) => ({
      success,
      metadata: {
        processingTime: Date.now() - startTime,
        timestamp: new Date().toISOString(),
        workerVersion: "1.1.0",
      },
    });
    let screenshotUrl: string | undefined;
    let thumbnailUrl: string | undefined;
    let violationsScreenshotUrl: string | undefined;
    let stored = false;

    logger.info(`Processing job ${job.id} for URL: ${url}`);

    try {
      const current = await checkpoint();
      // Scoring can be resumed from persisted results, including the page context.
      if (current.status === "SCAN_COMPLETE") {
        await this.aiQueue.add("priority-scoring", {
          scanJobId: job.id,
          jobDbId,
          revision,
          url,
          statusId,
        });
        return done();
      }
      await prisma.scanJob.update({
        where: { ...where, status: current.status },
        data: { status: "SCANNING" },
        select: { id: true },
      });
      await this.updateProgress(job, {
        step: "SCANNING",
        progress: 15,
        message: `Scanning ${url}...`,
      });

      const scan = async () => {
        const plan = await planScan(jobDbId, this.sessions);
        const result = await this.scanner.runScan(
          plan.url,
          job.id as string,
          { ...options, ...plan.options, inMemoryScreenshots: Boolean(this.uploadStorage) },
          checkpoint,
        );
        return { plan, result };
      };
      const { result } = await scan().catch(async (error) => {
        // The site may have ended a saved session early. Sign in again once.
        const profileId = error instanceof BlockedError && error.status === "BLOCKED" && (await this.resetSession(jobDbId));
        if (!profileId) throw error;
        return scan();
      });

      if (result.screenshotPaths) {
        await this.updateProgress(job, {
          step: "PROCESSING_SCREENSHOTS",
          progress: 40,
          message: "Saving screenshots...",
        });
        await checkpoint();
        const urls = await this.storeCaptures(result.screenshotPaths);
        thumbnailUrl = urls.thumbnail;
        screenshotUrl = urls.original;
        violationsScreenshotUrl = urls.violations;
      }

      const tagsByRule: Record<string, string[]> = {};
      for (const v of result.violations) {
        if (v.tags && v.tags.length > 0) {
          tagsByRule[v.id] = v.tags;
        }
      }

      // Store compact scan metadata in ScanJob.result (avoid duplicating full violation
      // payloads and avoid leaking local filesystem paths).
      const compactResult = {
        url: result.url,
        timestamp: result.timestamp,
        violationCount: result.violations.length,
        passes: result.passes,
        incomplete: result.incomplete,
        inapplicable: result.inapplicable,
        tagsByRule,
        testEnvironment: result.testEnvironment,
        statesTested: result.statesTested,
        // The engine couldn't decide these. They need a person, not a verdict.
        review: result.possibleViolations.slice(0, 40).map((rule) => ({
          id: rule.id,
          impact: rule.impact,
          help: rule.help,
          description: rule.description,
          helpUrl: rule.helpUrl,
          tags: rule.tags,
          count: rule.nodes.length,
          nodes: rule.nodes.slice(0, 5).map(({ html, target, box }) => ({ html: html.slice(0, 600), target, box })),
        })),
      };

      // Claim the run and write the capture and findings in one transaction.
      // A pause, delete or newer revision wins before any findings are mutated.
      const clean = result.violations.length === 0;
      stored = await prisma.$transaction(async (tx) => {
        const saved = await tx.scanJob.updateMany({
          where: { ...where, status: "SCANNING" },
          data: {
            result: compactResult as any,
            engineVersion: result.engineVersion,
            error: null,
            screenshotUrl,
            thumbnailUrl,
            violationsScreenshotUrl,
            status: clean ? "COMPLETED" : "SCAN_COMPLETE",
            ...(clean
              ? {
                  completedAt: new Date(),
                  transformedResult: [],
                  priority: {
                    summary: {
                      totalViolations: 0,
                      criticalCount: 0,
                      highCount: 0,
                      mediumCount: 0,
                      lowCount: 0,
                      averageScore: 0,
                    },
                    recommendations: {
                      immediate: [],
                      shortTerm: [],
                      longTerm: [],
                    },
                  } as any,
                }
              : {}),
          },
        });
        if (!saved.count) return false;
        await tx.accessibilityViolation.deleteMany({
          where: { scanJobId: job.data.jobDbId },
        });

        if (result.violations.length > 0) {
          await tx.accessibilityViolation.createMany({
            data: result.violations.map((violation) => ({
              scanJobId: job.data.jobDbId,
              ruleId: violation.id,
              impact: (violation.impact || "minor").toUpperCase() as any,
              description: violation.description,
              help: violation.help,
              helpUrl: violation.helpUrl,
              nodes: violation.nodes as any,
              tags: violation.tags ?? [],
              priorityScore: 0,
              priority: "LOW",
            })),
          });
        }
        return true;
      });
      if (!stored) return done(false);

      if (clean) {
        await this.updateProgress(job, {
          step: "COMPLETED",
          progress: 100,
          message: "Scan completed with no automated issues",
        });

        return done();
      }

      await Promise.all([
        this.updateProgress(job, {
          step: "AI_QUEUED",
          progress: 60,
          message: "Queueing priority scoring...",
        }),
        this.aiQueue.add("priority-scoring", {
          scanJobId: job.id,
          jobDbId: job.data.jobDbId,
          url,
          statusId,
          revision,
          context: {
            url,
            pageTitle: result.testEnvironment.pageTitle,
            viewport: result.testEnvironment.viewport,
            userAgent: result.testEnvironment.userAgent,
            complianceLevel: "AA",
          },
          tagsByRule,
        }),
      ]);

      return done();
    } catch (error) {
      if (!(await prisma.scanJob.findUnique({ where, select: { id: true } })))
        return done(false);
      const maxAttempts = job.opts.attempts ?? 1;
      const blocked = error instanceof BlockedError;
      const isFinalAttempt = blocked || job.attemptsMade + 1 >= maxAttempts;

      if (isFinalAttempt) {
        await prisma.scanJob
          .updateMany({
            where,
            data: {
              status: blocked ? error.status : "FAILED",
              error: failureMessage(error),
            },
          })
          .catch((err) => logger.error("Could not save job failure", err));
        await this.updateProgress(job, {
          step: "FAILED",
          progress: 0,
          message: failureMessage(error),
        });
      } else {
        logger.warn(
          `Scan job ${job.id} attempt ${job.attemptsMade + 1}/${maxAttempts} failed, retrying...`,
        );
      }

      if (blocked) throw new UnrecoverableError(error.message);
      throw error;
    } finally {
      if (!stored) {
        const urls = [screenshotUrl, thumbnailUrl, violationsScreenshotUrl].filter(
          (url): url is string => !!url,
        );
        if (urls.length)
          await prisma.pendingCaptureDeletion.createMany({
            data: urls.map((url) => ({ url })),
            skipDuplicates: true,
          });
      }
    }
  }

  /** Only a session that came from signing in can be renewed. */
  private async resetSession(scanId: string) {
    const scan = await prisma.scanJob.findUnique({ where: { id: scanId }, select: { profileId: true } });
    if (!scan?.profileId) return null;
    const profile = await prisma.authProfile.findUnique({
      where: { id: scan.profileId, status: "VERIFIED", method: { in: ["FORM", "STEPS"] }, session: { not: null } },
      select: { id: true },
    });
    if (!profile) return null;
    await this.sessions.forget(profile.id);
    return profile.id;
  }

  async close(): Promise<void> {
    logger.info("Closing scan worker...");
    await this.worker.close();
    await this.aiQueue.close();
    await this.scanner.close();
    this.workerConnection.disconnect();
    this.aiQueueConnection.disconnect();
  }

  getWorker(): Worker<ScanJobData, ScanJobResult> {
    return this.worker;
  }
}

/** What went wrong, without the browser's call log. */
function failureMessage(error: unknown) {
  const text = error instanceof Error ? error.message : "";
  if (/ERR_NAME_NOT_RESOLVED/.test(text)) return "This address doesn’t exist.";
  if (/ERR_CONNECTION|ERR_ADDRESS_UNREACHABLE|ERR_EMPTY_RESPONSE|ERR_TUNNEL|ERR_PROXY/.test(text)) return "The site refused the connection.";
  if (/ERR_CERT|ERR_SSL/.test(text)) return "The site’s security certificate isn’t valid.";
  if (/ERR_BLOCKED_BY_CLIENT/.test(text)) return "The page went to a site that isn’t approved for this environment.";
  if (/ERR_TOO_MANY_REDIRECTS/.test(text)) return "The page keeps redirecting.";
  if (/Timeout .*exceeded/.test(text)) return "The page took too long to load.";
  return text.split("\n")[0]!.slice(0, 500) || "The scan failed.";
}

let scanWorkerInstance: ScanWorker | null = null;

export function getScanWorker(): ScanWorker {
  if (!scanWorkerInstance) {
    scanWorkerInstance = new ScanWorker();
  }
  return scanWorkerInstance;
}
