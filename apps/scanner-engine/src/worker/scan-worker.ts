import { Job, Worker, Queue } from "bullmq";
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

export class ScanWorker {
  private worker: Worker<ScanJobData, ScanJobResult>;
  private scanner: AccessibilityScanner;
  private workerConnection: Redis;
  private aiQueueConnection: Redis;
  private aiQueue: Queue;
  private uploadStorage = config.storage.uploadthingSecret
    ? getUploadThingStorage()
    : null;

  constructor() {
    this.scanner = new AccessibilityScanner();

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

  private async processJob(
    job: Job<ScanJobData, ScanJobResult>,
  ): Promise<ScanJobResult> {
    const startTime = Date.now();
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

      const result = await this.scanner.runScan(
        url,
        job.id as string,
        {
          ...options,
          inMemoryScreenshots: Boolean(this.uploadStorage),
        },
        checkpoint,
      );

      if (result.screenshotPaths && !this.uploadStorage) {
        const { original, violations } = result.screenshotPaths;
        if (original) screenshotUrl = `/api/screenshots/${original.name}`;
        if (violations) {
          violationsScreenshotUrl = `/api/screenshots/${violations.name}`;
        }
      } else if (result.screenshotPaths && this.uploadStorage) {
        await this.updateProgress(job, {
          step: "PROCESSING_SCREENSHOTS",
          progress: 40,
          message: "Uploading screenshots...",
        });

        const screenshots: BufferScreenshotUpload[] = [];
        if (result.screenshotPaths.original?.buffer) {
          screenshots.push({
            buffer: result.screenshotPaths.original.buffer,
            fileName: result.screenshotPaths.original.name,
            type: "original",
          });
        }
        if (result.screenshotPaths.violations?.buffer) {
          screenshots.push({
            buffer: result.screenshotPaths.violations.buffer,
            fileName: result.screenshotPaths.violations.name,
            type: "violations",
          });
        }

        if (screenshots.length > 0) {
          await checkpoint();
          const uploadedUrls: { original?: string; violations?: string } =
            await this.uploadStorage
              .uploadScreenshotBuffers(screenshots)
              .catch((error) => {
                logger.error(
                  `Failed to upload screenshots for job ${job.id}:`,
                  error,
                );
                return {};
              });
          screenshotUrl = uploadedUrls.original;
          violationsScreenshotUrl = uploadedUrls.violations;
        }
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
      };

      // Claim the run and write the capture and findings in one transaction.
      // A pause, delete or newer revision wins before any findings are mutated.
      const clean = result.violations.length === 0;
      stored = await prisma.$transaction(async (tx) => {
        const saved = await tx.scanJob.updateMany({
          where: { ...where, status: "SCANNING" },
          data: {
            result: compactResult as any,
            screenshotUrl,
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
      const isFinalAttempt = job.attemptsMade + 1 >= maxAttempts;

      if (isFinalAttempt) {
        await prisma.scanJob
          .updateMany({
            where,
            data: {
              status: "FAILED",
              error:
                error instanceof Error
                  ? error.message.slice(0, 500)
                  : "Job processing failed",
            },
          })
          .catch((err) => logger.error("Could not save job failure", err));
        await this.updateProgress(job, {
          step: "FAILED",
          progress: 0,
          message: "Scan failed. Check the URL and the scanner logs.",
        });
      } else {
        logger.warn(
          `Scan job ${job.id} attempt ${job.attemptsMade + 1}/${maxAttempts} failed, retrying...`,
        );
      }

      throw error;
    } finally {
      if (!stored) {
        const urls = [screenshotUrl, violationsScreenshotUrl].filter(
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

let scanWorkerInstance: ScanWorker | null = null;

export function getScanWorker(): ScanWorker {
  if (!scanWorkerInstance) {
    scanWorkerInstance = new ScanWorker();
  }
  return scanWorkerInstance;
}
