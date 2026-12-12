import { Job, Worker } from "bullmq";
import { getRedisConnection, Redis, setCache } from "@beacon/redis";
import { logger } from "@beacon/logger";
import { getPriorityScorer } from "../services/priority-scorer";
import { config } from "../config";
import { AccessibilityViolation, prisma } from "@beacon/db";

interface AIJobData {
  scanJobId: string;
  violations: AccessibilityViolation[];
  url: string;
  statusId?: string;
  jobDbId: string;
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
  private redisConnection: Redis;

  constructor() {
    this.scorer = getPriorityScorer();
    this.redisConnection = getRedisConnection(config.redis);

    this.worker = new Worker<AIJobData, AIJobResult>(
      config.redis.queueId,
      this.processJob.bind(this),
      {
        connection: this.redisConnection,
        concurrency: config.worker.concurrency,
      }
    );

    this.setupEventListeners();
    logger.info("AI worker started and listening...");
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
    message: string
  ): Promise<void> {
    try {
      const progressData = { step, progress, message };
      await setCache(statusId, progressData, 7200);
      logger.debug(`Updated scan job progress: ${step} (${progress}%)`);
    } catch (error) {
      logger.warn(`Failed to update scan job progress:`, error);
    }
  }

  private async processJob(
    job: Job<AIJobData, AIJobResult>
  ): Promise<AIJobResult> {
    const startTime = Date.now();
    const { scanJobId, statusId, jobDbId } = job.data;

    logger.info(`Processing AI job ${job.id} for scan job ${scanJobId}`);

    try {
      if (statusId) {
        await this.updateScanJobProgress(
          statusId,
          "AI_PROCESSING",
          80,
          this.scorer.usesAI
            ? "Analyzing violations with AI..."
            : "Estimating priorities locally..."
        );
      }

      const violations = await prisma.accessibilityViolation.findMany({
        where: {
          scanJobId: jobDbId,
        },
      });
      const priorityScores = await this.scorer.createPriorityScore(violations);

      await prisma.$transaction(async (tx) => {
        // Create explanations in batch if any violations have explanations
        const explanationsToCreate = priorityScores.violations
          .filter(
            (v) =>
              v.detailedExplanation &&
              v.technicalRecommendation &&
              v.explanation &&
              v.ruleId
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

        for (const score of priorityScores.violations) {
          await tx.accessibilityViolation.update({
            where: { id: score.id, scanJobId: jobDbId },
            data: { priorityScore: score.totalScore, priority: score.priority },
          });
        }

        await tx.scanJob.update({
          where: { id: jobDbId },
          data: {
            transformedResult: (priorityScores.transformedResult ?? []).map(
              (v) => ({ ...v })
            ),
            status: "COMPLETED",
            completedAt: new Date(),
          },
        });
      });

      if (statusId) {
        await this.updateScanJobProgress(
          statusId,
          "COMPLETED",
          100,
          "Analysis completed successfully"
        );
      }

      const processingTime = Date.now() - startTime;

      return {
        success: true,
        priorityScores,
        metadata: {
          processingTime,
          timestamp: new Date().toISOString(),
          workerVersion: "1.0.0",
        },
      };
    } catch (error) {
      await prisma.scanJob
        .update({
          where: { id: job.data.jobDbId },
          data: { status: "FAILED", error: "Job processing failed" },
        })
        .catch((err) => logger.error("Could not save job failure", err));
      if (statusId) {
        await this.updateScanJobProgress(
          statusId,
          "FAILED",
          0,
          "Priority scoring failed. Check the worker logs."
        );
      }

      throw error;
    }
  }

  async close(): Promise<void> {
    logger.info("Closing AI worker...");
    await this.worker.close();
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
