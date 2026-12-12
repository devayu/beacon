import { Job, Worker } from "bullmq";
import { createRedisConnection, Redis, setCache } from "@beacon/redis";
import { logger } from "@beacon/logger";
import { getPriorityScorer } from "../services/priority-scorer";
import { config } from "../config";
import {
  AccessibilityViolation,
  Prisma,
  prisma,
  checkRun,
  runWhere,
} from "@beacon/db";
import { ViolationContext } from "../types";

interface AIJobData {
  scanJobId: string;
  violations?: AccessibilityViolation[];
  url: string;
  statusId?: string;
  jobDbId: string;
  revision?: number;
  context?: ViolationContext;
  tagsByRule?: Record<string, string[]>;
}

interface AIJobResult {
  success: boolean;
  priorityScores?: any;
  error?: any;
  metadata: {
    processingTime: number;
    timestamp: string;
    workerVersion: string;
  };
}

export class AIWorker {
  private worker: Worker<AIJobData, AIJobResult>;
  private scorer: ReturnType<typeof getPriorityScorer>;
  private workerConnection: Redis;

  constructor() {
    this.scorer = getPriorityScorer();
    // Dedicated Redis connection for BullMQ's blocking worker commands
    this.workerConnection = createRedisConnection(config.redis);

    this.worker = new Worker<AIJobData, AIJobResult>(
      config.redis.queueId,
      this.processJob.bind(this),
      {
        connection: this.workerConnection,
        concurrency: config.worker.concurrency,
      },
    );

    this.setupEventListeners();
    logger.info(
      `AI worker started and listening (concurrency=${config.worker.concurrency})...`,
    );
  }

  private setupEventListeners(): void {
    this.worker.on("completed", (job) => {
      logger.info(`AI Worker completed job ${job.id}`);
    });

    this.worker.on("failed", (job, error) => {
      logger.error(`AI Worker failed job ${job?.id}:`, error);
    });

    this.worker.on("error", (error) => {
      logger.error("AI Worker error:", error);
    });

    this.worker.on("stalled", (jobId) => {
      logger.warn(`AI Job ${jobId} stalled`);
    });
  }

  private async updateScanJobProgress(
    statusId: string,
    step: string,
    progress: number,
    message: string,
  ): Promise<void> {
    try {
      const progressData = { step, progress, message };
      await setCache(statusId, progressData, 7200);
      logger.debug(`Updated scan job progress: ${step} (${progress}%)`);
    } catch (error) {
      logger.warn(`Failed to update scan job progress:`, error);
    }
  }

  private async resolveContext(jobData: AIJobData): Promise<ViolationContext> {
    const baseContext: ViolationContext = {
      url: jobData.url,
      complianceLevel: "AA",
      ...jobData.context,
    };

    if (jobData.tagsByRule) {
      baseContext.tagsByRule = jobData.tagsByRule;
    }

    // Backfill page metadata / tagsByRule from ScanJob.result if not present on the queue payload
    if (!baseContext.tagsByRule || !baseContext.pageTitle) {
      const scanJob = await prisma.scanJob.findUnique({
        where: { id: jobData.jobDbId },
        select: { result: true },
      });
      const resultObj = scanJob?.result as
        | {
            tagsByRule?: Record<string, string[]>;
            testEnvironment?: {
              pageTitle?: string;
              viewport?: { width: number; height: number };
              userAgent?: string;
              colorSchemesTested?: Array<"light" | "dark">;
            };
          }
        | null
        | undefined;

      if (resultObj?.tagsByRule && !baseContext.tagsByRule) {
        baseContext.tagsByRule = resultObj.tagsByRule;
      }
      if (resultObj?.testEnvironment) {
        baseContext.pageTitle ??= resultObj.testEnvironment.pageTitle;
        baseContext.viewport ??= resultObj.testEnvironment.viewport;
        baseContext.userAgent ??= resultObj.testEnvironment.userAgent;
        baseContext.colorSchemesTested ??=
          resultObj.testEnvironment.colorSchemesTested;
      }
    }

    return baseContext;
  }

  private async processJob(
    job: Job<AIJobData, AIJobResult>,
  ): Promise<AIJobResult> {
    const startTime = Date.now();
    const { scanJobId, statusId, jobDbId, revision } = job.data;
    const where = runWhere(jobDbId, revision);
    const checkpoint = () => checkRun(jobDbId, revision);

    logger.info(`Processing AI job ${job.id} for scan job ${scanJobId}`);

    try {
      await checkpoint();
      const [, violations, context] = await Promise.all([
        statusId
          ? this.updateScanJobProgress(
              statusId,
              "AI_PROCESSING",
              80,
              this.scorer.usesAI
                ? "Analyzing violations with AI..."
                : "Estimating priorities locally...",
            )
          : Promise.resolve(),
        prisma.accessibilityViolation.findMany({
          where: { scanJobId: jobDbId },
        }),
        this.resolveContext(job.data),
      ]);

      const priorityScores = await this.scorer.createPriorityScore(
        violations,
        context,
        checkpoint,
      );

      await prisma.$transaction(async (tx) => {
        // Persist ScanJob.priority (summary, recommendations, and factor breakdowns)
        // alongside transformedResult so no AI-generated scoring data is discarded.
        const factorsByRule = Object.fromEntries(
          priorityScores.violations.map((v) => [
            v.ruleId,
            {
              totalScore: v.totalScore,
              priority: v.priority,
              recommendation: v.recommendation,
              factors: v.factors,
            },
          ]),
        );

        await tx.scanJob.update({
          where,
          data: {
            priority: {
              summary: priorityScores.summary,
              recommendations: priorityScores.recommendations,
              factorsByRule,
            } as any,
            transformedResult: (priorityScores.transformedResult ?? []).map(
              (v) => ({ ...v }),
            ) as any,
            status: "COMPLETED",
            completedAt: new Date(),
          },
        });
        // Persist newly generated AI explanations keyed by axe ruleId
        const explanationsToCreate = priorityScores.violations
          .filter(
            (v) =>
              v.detailedExplanation &&
              !v.detailedExplanation.endsWith("Priority estimated locally.") &&
              v.technicalRecommendation &&
              v.explanation &&
              v.ruleId,
          )
          .map((v) => ({
            detailedExplanation: v.detailedExplanation,
            recommendation: v.technicalRecommendation,
            explanation: v.explanation,
            issueCode: v.ruleId,
          }));

        if (this.scorer.usesAI && explanationsToCreate.length > 0) {
          await tx.explanation.createMany({
            data: explanationsToCreate,
            skipDuplicates: true,
          });
        }

        // Single bulk parameterized UPDATE instead of N sequential updates
        if (priorityScores.violations.length > 0) {
          const rows = priorityScores.violations.map(
            (score) =>
              Prisma.sql`(${score.id}, ${score.totalScore}::int, ${score.priority}::"PriorityLevel")`,
          );
          await tx.$executeRaw`
            UPDATE "accessibility_violation" AS av
            SET "priorityScore" = v.score, "priority" = v.priority
            FROM (VALUES ${Prisma.join(rows)}) AS v(id, score, priority)
            WHERE av."id" = v.id AND av."scanJobId" = ${jobDbId}
          `;
        }
      });

      if (statusId) {
        await this.updateScanJobProgress(
          statusId,
          "COMPLETED",
          100,
          "Analysis completed successfully",
        );
      }

      const processingTime = Date.now() - startTime;

      return {
        success: true,
        priorityScores,
        metadata: {
          processingTime,
          timestamp: new Date().toISOString(),
          workerVersion: "1.1.0",
        },
      };
    } catch (error) {
      if (!(await prisma.scanJob.findUnique({ where, select: { id: true } }))) {
        return {
          success: false,
          metadata: {
            processingTime: Date.now() - startTime,
            timestamp: new Date().toISOString(),
            workerVersion: "1.1.0",
          },
        };
      }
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
        if (statusId) {
          await this.updateScanJobProgress(
            statusId,
            "FAILED",
            0,
            "Priority scoring failed. Check the worker logs.",
          );
        }
      } else {
        logger.warn(
          `AI job ${job.id} attempt ${job.attemptsMade + 1}/${maxAttempts} failed, retrying...`,
        );
      }

      throw error;
    }
  }

  async close(): Promise<void> {
    logger.info("Closing AI worker...");
    await this.worker.close();
    this.workerConnection.disconnect();
  }

  getWorker(): Worker<AIJobData, AIJobResult> {
    return this.worker;
  }
}

let aiWorkerInstance: AIWorker | null = null;

export function getAIWorker(): AIWorker {
  if (!aiWorkerInstance) {
    aiWorkerInstance = new AIWorker();
  }
  return aiWorkerInstance;
}
