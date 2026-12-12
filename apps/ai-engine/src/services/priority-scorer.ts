import { createHash } from "node:crypto";
import { GoogleGenAI } from "@google/genai";
import OpenAI from "openai";
import { AccessibilityViolation, prisma } from "@beacon/db";
import { logger } from "@beacon/logger";
import { mgetCache, setCache } from "@beacon/redis";
import {
  AIProviderConfig,
  BatchPriorityResult,
  PriorityFactor,
  PriorityScoreFactors,
  TransformedViolationResult,
  ViolationContext,
  ViolationPriorityScore,
} from "../types";
import {
  buildBatchPrompt,
  GEMINI_RESPONSE_SCHEMA,
  getSystemPrompt,
  OPENAI_RESPONSE_SCHEMA,
} from "../utils/prompt";
import { config as envConfig } from "../config";

interface CachedRuleExplanation {
  explanation: string;
  detailedExplanation: string;
  recommendation: string;
}

interface CachedFindingScore {
  factors: PriorityScoreFactors;
  totalScore: number;
  rawScore: number;
  priority: "URGENT" | "HIGH" | "MEDIUM" | "LOW";
  recommendation: string;
  explanation: string;
  detailedExplanation: string;
  technicalRecommendation: string;
}

const FINDING_CACHE_PREFIX = "ai:score:v2:";
const FINDING_CACHE_TTL_SECONDS = 60 * 60 * 24; // 24 hours

const FACTOR_WEIGHTS = {
  impact: 0.25,
  reach: 0.2,
  frequency: 0.15,
  legalRisk: 0.2,
  reuseFactor: 0.1,
  effort: 0.1,
} as const;

const DOCUMENT_WIDE_RULES = new Set([
  "html-has-lang",
  "html-lang-valid",
  "document-title",
  "meta-viewport",
  "bypass",
  "landmark-one-main",
  "page-has-heading-one",
  "region",
]);

function clampScore(value: unknown, fallback: number): number {
  const num = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(1, Math.min(10, Math.round(num)));
}

function normalizeFactor(
  raw: unknown,
  fallbackScore: number,
  fallbackReasoning: string
): PriorityFactor {
  if (raw && typeof raw === "object") {
    const obj = raw as { score?: unknown; reasoning?: unknown };
    return {
      score: clampScore(obj.score, fallbackScore),
      reasoning:
        typeof obj.reasoning === "string" && obj.reasoning.trim().length > 0
          ? obj.reasoning.trim()
          : fallbackReasoning,
    };
  }
  return { score: fallbackScore, reasoning: fallbackReasoning };
}

export class PriorityScorer {
  private openai?: OpenAI;
  private genai?: GoogleGenAI;
  private config: AIProviderConfig;
  private ruleExplanationCache = new Map<string, CachedRuleExplanation>();

  constructor(config: Partial<AIProviderConfig> = {}) {
    const provider =
      config.provider ?? (envConfig.model.gemini ? "gemini" : "openai");
    this.config = {
      provider,
      model: provider === "gemini" ? "gemini-3.5-flash-lite" : "gpt-4o-mini",
      temperature: 0,
      maxTokens: 8192,
      timeoutMs: envConfig.model.timeoutMs,
      batchSize: envConfig.model.batchSize,
      batchConcurrency: envConfig.model.batchConcurrency,
      geminiThinkingBudget: envConfig.model.geminiThinkingBudget,
      ...config,
    };

    if (provider === "gemini" && envConfig.model.gemini) {
      this.genai = new GoogleGenAI({ apiKey: envConfig.model.gemini });
    } else if (provider === "openai" && envConfig.model.openai) {
      this.openai = new OpenAI({ apiKey: envConfig.model.openai });
    } else {
      logger.info("No AI key configured, using local axe priority estimates");
    }
  }

  get usesAI() {
    return Boolean(this.genai || this.openai);
  }

  async createPriorityScore(
    violations: AccessibilityViolation[],
    context?: ViolationContext,
    checkpoint?: () => Promise<unknown>
  ): Promise<BatchPriorityResult> {
    if (!violations || violations.length === 0) {
      return this.createEmptyResult();
    }

    if (!this.usesAI) {
      return this.createBatchResult(
        violations.map((v) => this.createDefaultScore(v, context))
      );
    }

    try {
      logger.info(
        `Analyzing ${violations.length} violations for priority scoring`
      );

      // 1. Check Redis finding fingerprint cache for unchanged re-scan findings
      const fingerprints = violations.map((v) =>
        this.buildFindingCacheKey(v, context)
      );
      const cachedScores = await mgetCache<CachedFindingScore>(
        fingerprints
      ).catch((err) => {
        logger.warn("Redis finding cache lookup failed, continuing live:", err);
        return violations.map(() => null);
      });

      const resolvedById = new Map<string, ViolationPriorityScore>();
      const uncached: Array<{
        violation: AccessibilityViolation;
        cacheKey: string;
      }> = [];

      violations.forEach((violation, idx) => {
        const hit = cachedScores[idx];
        if (hit && hit.factors && typeof hit.totalScore === "number") {
          resolvedById.set(violation.id, {
            id: violation.id,
            ruleId: violation.ruleId,
            factors: hit.factors,
            totalScore: hit.totalScore,
            rawScore: hit.rawScore,
            priority: hit.priority,
            recommendation: hit.recommendation,
            explanation: hit.explanation,
            detailedExplanation: hit.detailedExplanation,
            technicalRecommendation: hit.technicalRecommendation,
          });
        } else {
          uncached.push({ violation, cacheKey: fingerprints[idx]! });
        }
      });

      if (resolvedById.size > 0) {
        logger.info(
          `Reused ${resolvedById.size}/${violations.length} cached AI scores; scoring ${uncached.length} fresh`
        );
      }

      if (uncached.length > 0) {
        // 2. Load known rule explanations from L1/DB so LLM skips regenerating static explanations
        const cachedExplanations = await this.loadRuleExplanations(
          uncached.map((u) => u.violation.ruleId)
        );

        // 3. Split uncached violations into batches and execute concurrently with bounded parallelism
        const batchSize = this.config.batchSize ?? 15;
        const batchConcurrency = this.config.batchConcurrency ?? 3;
        const batches: Array<typeof uncached> = [];
        for (let i = 0; i < uncached.length; i += batchSize) {
          batches.push(uncached.slice(i, i + batchSize));
        }

        const cacheWrites: Promise<unknown>[] = [];
        const runBatch = async (batchItems: typeof uncached) => {
          const batchViolations = batchItems.map((b) => b.violation);
          const { scores, usedAI } = await this.processBatch(
            batchViolations,
            context,
            cachedExplanations
          );

          const keyByViolationId = new Map(
            batchItems.map((b) => [b.violation.id, b.cacheKey])
          );

          for (const score of scores) {
            resolvedById.set(score.id, score);

            // Populate in-memory rule explanation cache and Redis finding cache only for AI-backed scores
            if (usedAI && !score.detailedExplanation.endsWith("Priority estimated locally.")) {
              if (!this.ruleExplanationCache.has(score.ruleId)) {
                this.ruleExplanationCache.set(score.ruleId, {
                  explanation: score.explanation,
                  detailedExplanation: score.detailedExplanation,
                  recommendation: score.technicalRecommendation,
                });
              }

              const cacheKey = keyByViolationId.get(score.id);
              if (cacheKey) {
                const payload: CachedFindingScore = {
                  factors: score.factors,
                  totalScore: score.totalScore,
                  rawScore: score.rawScore ?? score.totalScore,
                  priority: score.priority,
                  recommendation: score.recommendation,
                  explanation: score.explanation,
                  detailedExplanation: score.detailedExplanation,
                  technicalRecommendation: score.technicalRecommendation,
                };
                cacheWrites.push(
                  setCache(cacheKey, payload, FINDING_CACHE_TTL_SECONDS).catch(
                    () => undefined
                  )
                );
              }
            }
          }
        };

        for (let i = 0; i < batches.length; i += batchConcurrency) {
          await checkpoint?.();
          const windowBatches = batches.slice(i, i + batchConcurrency);
          await Promise.all(windowBatches.map(runBatch));
        }

        if (cacheWrites.length > 0) {
          await Promise.all(cacheWrites);
        }
      }

      const violationScores = violations.map(
        (v) => resolvedById.get(v.id) ?? this.createDefaultScore(v, context)
      );

      return this.createBatchResult(violationScores);
    } catch (error) {
      logger.error("Priority scoring failed:", error);
      throw new Error(
        `Priority scoring failed: ${error instanceof Error ? error.message : "Unknown error"}`
      );
    }
  }

  private buildFindingCacheKey(
    violation: AccessibilityViolation,
    context?: ViolationContext
  ): string {
    const sampleNodes = (violation.nodes ?? []).slice(0, 3).map((n: any) => ({
      html: typeof n?.html === "string" ? n.html.slice(0, 200) : "",
      target: Array.isArray(n?.target) ? n.target : [],
      colorScheme: n?.colorScheme ?? "light",
      checkData: n?.checkData ?? null,
    }));
    const tags = context?.tagsByRule?.[violation.ruleId] ?? [];

    const hash = createHash("sha256")
      .update(
        JSON.stringify({
          provider: this.config.provider,
          model: this.config.model,
          url: context?.url ?? "",
          compliance: context?.complianceLevel ?? "AA",
          ruleId: violation.ruleId,
          impact: violation.impact,
          nodeCount: violation.nodes.length,
          tags,
          sampleNodes,
        })
      )
      .digest("hex")
      .slice(0, 32);

    return `${FINDING_CACHE_PREFIX}${hash}`;
  }

  private async loadRuleExplanations(
    ruleIds: string[]
  ): Promise<Map<string, CachedRuleExplanation>> {
    const result = new Map<string, CachedRuleExplanation>();
    const missing: string[] = [];

    for (const ruleId of new Set(ruleIds)) {
      const hit = this.ruleExplanationCache.get(ruleId);
      if (hit) {
        result.set(ruleId, hit);
      } else {
        missing.push(ruleId);
      }
    }

    if (missing.length > 0) {
      try {
        const rows = await prisma.explanation.findMany({
          where: { issueCode: { in: missing } },
          select: {
            issueCode: true,
            explanation: true,
            detailedExplanation: true,
            recommendation: true,
          },
        });
        for (const row of rows) {
          const entry: CachedRuleExplanation = {
            explanation: row.explanation,
            detailedExplanation: row.detailedExplanation,
            recommendation: row.recommendation,
          };
          this.ruleExplanationCache.set(row.issueCode, entry);
          result.set(row.issueCode, entry);
        }
      } catch (err) {
        logger.warn("Could not read Explanation cache from DB:", err);
      }
    }

    return result;
  }

  private async processBatch(
    violations: AccessibilityViolation[],
    context: ViolationContext | undefined,
    cachedExplanations: Map<string, CachedRuleExplanation>
  ): Promise<{ scores: ViolationPriorityScore[]; usedAI: boolean }> {
    const cachedRuleIds = new Set(cachedExplanations.keys());
    const prompt = buildBatchPrompt(violations, context, cachedRuleIds);

    try {
      const response =
        this.config.provider === "openai"
          ? await this.callOpenAI(prompt)
          : (await this.callGemini(prompt)) ?? "";

      const scores = this.parseAIResponse(
        response,
        violations,
        context,
        cachedExplanations
      );
      return { scores, usedAI: true };
    } catch (error) {
      logger.error("AI API call failed, falling back to local estimates:", error);
      return {
        scores: violations.map((v) => this.createDefaultScore(v, context)),
        usedAI: false,
      };
    }
  }

  private async callGemini(prompt: string): Promise<string | undefined> {
    const timeoutMs = this.config.timeoutMs ?? 25000;
    const res = await this.genai!.models.generateContent({
      model: this.config.model,
      contents: [
        {
          role: "user",
          parts: [{ text: prompt }],
        },
      ],
      config: {
        systemInstruction: getSystemPrompt(),
        temperature: this.config.temperature,
        maxOutputTokens: this.config.maxTokens ?? 8192,
        responseMimeType: "application/json",
        responseSchema: GEMINI_RESPONSE_SCHEMA,
        // Flash Lite rejects an explicit zero budget. Use its default unless configured.
        thinkingConfig: this.config.geminiThinkingBudget
          ? { thinkingBudget: this.config.geminiThinkingBudget }
          : undefined,
        abortSignal: AbortSignal.timeout(timeoutMs),
      },
    });

    return res.text;
  }

  private async callOpenAI(prompt: string): Promise<string> {
    const timeoutMs = this.config.timeoutMs ?? 25000;
    const response = await this.openai!.chat.completions.create(
      {
        model: this.config.model,
        messages: [
          { role: "system", content: getSystemPrompt() },
          { role: "user", content: prompt },
        ],
        temperature: this.config.temperature,
        max_tokens: this.config.maxTokens ?? 8192,
        response_format: {
          type: "json_schema",
          json_schema: OPENAI_RESPONSE_SCHEMA,
        },
      },
      { signal: AbortSignal.timeout(timeoutMs) }
    );

    return response.choices[0]?.message?.content || "";
  }

  private extractJsonArray(response: string): any[] {
    let jsonText = response.trim();

    // Strip accidental markdown code fences if a provider ignores responseMimeType
    const fenceMatch = jsonText.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
    if (fenceMatch?.[1]) {
      jsonText = fenceMatch[1].trim();
    }

    let parsed: unknown = JSON.parse(jsonText);

    // Unwrap double-encoded JSON string if returned
    if (typeof parsed === "string") {
      parsed = JSON.parse(parsed);
    }

    if (Array.isArray(parsed)) {
      return parsed;
    }
    if (
      parsed &&
      typeof parsed === "object" &&
      Array.isArray((parsed as { results?: unknown }).results)
    ) {
      return (parsed as { results: any[] }).results;
    }

    throw new Error("AI response did not contain a results array");
  }

  private parseAIResponse(
    response: string,
    violations: AccessibilityViolation[],
    context: ViolationContext | undefined,
    cachedExplanations: Map<string, CachedRuleExplanation>
  ): ViolationPriorityScore[] {
    try {
      const parsedScores = this.extractJsonArray(response);

      // Build lookup map keyed by normalized ruleId (and fallback violationId)
      const byRuleId = new Map<string, any>();
      for (const item of parsedScores) {
        if (!item || typeof item !== "object") continue;
        const key = String(item.ruleId ?? item.violationId ?? "")
          .trim()
          .toLowerCase();
        if (key && !byRuleId.has(key)) {
          byRuleId.set(key, item);
        }
      }

      logger.info(
        `Parsed AI scores: received ${parsedScores.length} item(s) for ${violations.length} violation(s)`
      );

      return violations.map((violation) => {
        const scoreData =
          byRuleId.get(violation.ruleId.toLowerCase()) ??
          byRuleId.get(violation.id.toLowerCase());

        if (!scoreData) {
          logger.warn(
            `AI response omitted ruleId=${violation.ruleId}; using calibrated local fallback for this item`
          );
          return this.createDefaultScore(violation, context);
        }

        const fallback = this.createDefaultScore(violation, context);
        const rawFactors = scoreData.factors ?? {};

        const factors: PriorityScoreFactors = {
          impact: normalizeFactor(
            rawFactors.impact,
            fallback.factors.impact.score,
            fallback.factors.impact.reasoning
          ),
          reach: normalizeFactor(
            rawFactors.reach,
            fallback.factors.reach.score,
            fallback.factors.reach.reasoning
          ),
          frequency: normalizeFactor(
            rawFactors.frequency,
            fallback.factors.frequency.score,
            fallback.factors.frequency.reasoning
          ),
          legalRisk: normalizeFactor(
            rawFactors.legalRisk,
            fallback.factors.legalRisk.score,
            fallback.factors.legalRisk.reasoning
          ),
          // Accept both corrected `reuseFactor` and legacy `reuseFactory`
          reuseFactor: normalizeFactor(
            rawFactors.reuseFactor ?? rawFactors.reuseFactory,
            fallback.factors.reuseFactor.score,
            fallback.factors.reuseFactor.reasoning
          ),
          effort: normalizeFactor(
            rawFactors.effort,
            fallback.factors.effort.score,
            fallback.factors.effort.reasoning
          ),
        };

        const rawScore = this.calculateWeightedScore(factors);
        const totalScore = clampScore(Math.round(rawScore), fallback.totalScore);
        const cachedExp = cachedExplanations.get(violation.ruleId);

        const explanation =
          (typeof scoreData.explanation === "string" &&
            scoreData.explanation.trim()) ||
          cachedExp?.explanation ||
          violation.description;

        const detailedExplanation =
          (typeof scoreData.detailedExplanation === "string" &&
            scoreData.detailedExplanation.trim()) ||
          cachedExp?.detailedExplanation ||
          violation.description;

        const technicalRecommendation =
          (typeof scoreData.technicalRecommendation === "string" &&
            scoreData.technicalRecommendation.trim()) ||
          cachedExp?.recommendation ||
          violation.help;

        const recommendation =
          (typeof scoreData.recommendation === "string" &&
            scoreData.recommendation.trim()) ||
          `Fix the ${violation.ruleId} issue: ${violation.help}`;

        return {
          id: violation.id,
          ruleId: violation.ruleId,
          factors,
          totalScore,
          rawScore,
          recommendation,
          explanation,
          detailedExplanation,
          technicalRecommendation,
          priority: this.determinePriority(rawScore),
        };
      });
    } catch (error) {
      logger.error("Failed to parse AI response:", error);
      return violations.map((v) => this.createDefaultScore(v, context));
    }
  }

  private calculateWeightedScore(factors: PriorityScoreFactors): number {
    return (
      factors.impact.score * FACTOR_WEIGHTS.impact +
      factors.reach.score * FACTOR_WEIGHTS.reach +
      factors.frequency.score * FACTOR_WEIGHTS.frequency +
      factors.legalRisk.score * FACTOR_WEIGHTS.legalRisk +
      factors.reuseFactor.score * FACTOR_WEIGHTS.reuseFactor +
      factors.effort.score * FACTOR_WEIGHTS.effort
    );
  }

  private determinePriority(
    score: number
  ): "URGENT" | "HIGH" | "MEDIUM" | "LOW" {
    if (score >= 8.5) return "URGENT";
    if (score >= 7.0) return "HIGH";
    if (score >= 5.0) return "MEDIUM";
    return "LOW";
  }

  private createDefaultScore(
    violation: AccessibilityViolation,
    context?: ViolationContext
  ): ViolationPriorityScore {
    const impactScore = this.getDefaultImpactScore(violation.impact);
    const nodes = (violation.nodes ?? []) as Array<{
      box?: { y?: number };
    }>;
    const nodeCount = nodes.length;
    const viewportHeight = context?.viewport?.height ?? 1080;
    const aboveFoldCount = nodes.filter(
      (n) => typeof n?.box?.y === "number" && n.box.y < viewportHeight
    ).length;
    const isDocWide = DOCUMENT_WIDE_RULES.has(violation.ruleId);

    const tags = context?.tagsByRule?.[violation.ruleId] ?? [];
    const isLevelA = tags.some((t) => /^wcag2\d*a$/.test(t));
    const isLevelAA = tags.some((t) => /^wcag2\d*aa$/.test(t));
    const isBestPracticeOnly =
      tags.length > 0 && !isLevelA && !isLevelAA && tags.includes("best-practice");

    const legalRiskScore = isLevelA
      ? Math.max(impactScore, 8)
      : isLevelAA
        ? Math.max(impactScore - 1, 6)
        : isBestPracticeOnly
          ? Math.min(impactScore, 4)
          : Math.max(3, impactScore - 1);

    const frequencyScore = isDocWide
      ? 9
      : Math.min(10, Math.max(2, Math.round(2 + Math.log2(Math.max(1, nodeCount)) * 2)));

    const reachScore = isDocWide
      ? 9
      : aboveFoldCount > 0
        ? Math.min(10, Math.max(6, impactScore))
        : Math.max(3, impactScore - 2);

    const reuseScore =
      isDocWide || nodeCount >= 5 ? 8 : nodeCount >= 2 ? 6 : 4;

    const effortScore = impactScore >= 8 ? 7 : 6;

    const factors: PriorityScoreFactors = {
      impact: {
        score: impactScore,
        reasoning: `${violation.impact} impact axe violation`,
      },
      reach: {
        score: reachScore,
        reasoning: isDocWide
          ? "Affects entire document"
          : aboveFoldCount > 0
            ? `${aboveFoldCount} above-the-fold element(s)`
            : "Below-the-fold elements",
      },
      frequency: {
        score: frequencyScore,
        reasoning: `${nodeCount} affected element(s)`,
      },
      legalRisk: {
        score: legalRiskScore,
        reasoning: isLevelA
          ? "WCAG Level A requirement"
          : isLevelAA
            ? "WCAG Level AA requirement"
            : isBestPracticeOnly
              ? "Best-practice recommendation"
              : "Standard WCAG compliance risk",
      },
      reuseFactor: {
        score: reuseScore,
        reasoning:
          nodeCount >= 5 || isDocWide
            ? "High template/component reuse"
            : "Localized fix",
      },
      effort: {
        score: effortScore,
        reasoning: "Estimated moderate implementation effort",
      },
    };

    const rawScore = this.calculateWeightedScore(factors);
    const totalScore = clampScore(Math.round(rawScore), 5);

    return {
      id: violation.id,
      ruleId: violation.ruleId,
      factors,
      totalScore,
      rawScore,
      recommendation: violation.help,
      explanation: violation.description,
      detailedExplanation: `${violation.impact} impact across ${nodeCount} element(s). Priority estimated locally.`,
      technicalRecommendation: violation.help,
      priority: this.determinePriority(rawScore),
    };
  }

  private getDefaultImpactScore(impact: string): number {
    switch (impact.toLowerCase()) {
      case "critical":
        return 10;
      case "serious":
        return 8;
      case "moderate":
        return 6;
      case "minor":
        return 3;
      default:
        return 5;
    }
  }

  private createEmptyResult(): BatchPriorityResult {
    return {
      violations: [],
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
      transformedResult: [],
    };
  }

  private createBatchResult(
    violationScores: ViolationPriorityScore[]
  ): BatchPriorityResult {
    const summary = {
      totalViolations: violationScores.length,
      criticalCount: violationScores.filter((v) => v.priority === "URGENT")
        .length,
      highCount: violationScores.filter((v) => v.priority === "HIGH").length,
      mediumCount: violationScores.filter((v) => v.priority === "MEDIUM")
        .length,
      lowCount: violationScores.filter((v) => v.priority === "LOW").length,
      averageScore:
        violationScores.length > 0
          ? Number(
              (
                violationScores.reduce((sum, v) => sum + v.totalScore, 0) /
                violationScores.length
              ).toFixed(2)
            )
          : 0,
    };

    const priorityOrder = { URGENT: 4, HIGH: 3, MEDIUM: 2, LOW: 1 };
    const sortedViolations = [...violationScores].sort((a, b) => {
      const priorityDiff =
        priorityOrder[b.priority] - priorityOrder[a.priority];
      if (priorityDiff !== 0) return priorityDiff;
      return (b.rawScore ?? b.totalScore) - (a.rawScore ?? a.totalScore);
    });

    const recommendations = {
      immediate: sortedViolations
        .filter((v) => v.priority === "URGENT")
        .slice(0, 3)
        .map((v) => v.recommendation),
      shortTerm: sortedViolations
        .filter((v) => v.priority === "HIGH")
        .slice(0, 5)
        .map((v) => v.recommendation),
      longTerm: sortedViolations
        .filter((v) => v.priority === "MEDIUM" || v.priority === "LOW")
        .slice(0, 3)
        .map((v) => v.recommendation),
    };

    const transformedResult = this.generateTransformedResult(sortedViolations);

    return {
      violations: sortedViolations,
      summary,
      recommendations,
      transformedResult,
    };
  }

  private generateTransformedResult(
    violationScores: ViolationPriorityScore[]
  ): TransformedViolationResult[] {
    return violationScores.map((violation) => ({
      ruleId: violation.ruleId,
      explanation: violation.explanation,
      detailedExplanation: violation.detailedExplanation,
      recommendation: violation.technicalRecommendation,
      plainRecommendation: violation.recommendation,
      priorityScore: violation.totalScore,
      priority: violation.priority,
      factors: violation.factors,
    }));
  }
}

let priorityScorerInstance: PriorityScorer | null = null;

export function getPriorityScorer(): PriorityScorer {
  if (!priorityScorerInstance) {
    priorityScorerInstance = new PriorityScorer();
  }
  return priorityScorerInstance;
}
