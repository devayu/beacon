import { AccessibilityViolation } from "@beacon/db";

export interface PriorityFactor {
  score: number;
  reasoning: string;
}

export interface PriorityScoreFactors {
  impact: PriorityFactor;
  reach: PriorityFactor;
  frequency: PriorityFactor;
  legalRisk: PriorityFactor;
  reuseFactor: PriorityFactor;
  effort: PriorityFactor;
}

export interface ViolationPriorityScore {
  ruleId: string;
  id: string;
  factors: PriorityScoreFactors;
  totalScore: number;
  rawScore?: number;
  recommendation: string;
  explanation: string;
  detailedExplanation: string;
  technicalRecommendation: string;
  priority: "URGENT" | "HIGH" | "MEDIUM" | "LOW";
}

export interface BatchPriorityResult {
  violations: ViolationPriorityScore[];
  summary: {
    totalViolations: number;
    criticalCount: number;
    highCount: number;
    mediumCount: number;
    lowCount: number;
    averageScore: number;
  };
  recommendations: {
    immediate: string[];
    shortTerm: string[];
    longTerm: string[];
  };
  transformedResult?: TransformedViolationResult[];
}

export interface ViolationContext {
  url: string;
  pageTitle?: string;
  userAgent?: string;
  viewport?: { width: number; height: number };
  industry?: string;
  complianceLevel?: "AA" | "AAA";
  tagsByRule?: Record<string, string[]>;
  colorSchemesTested?: Array<"light" | "dark">;
}

export interface EnhancedViolation extends AccessibilityViolation {
  context?: ViolationContext;
  wcagCodes?: string[];
  wcagLevel?: "A" | "AA" | "AAA";
}

export interface AIProviderConfig {
  provider: "openai" | "gemini";
  model: string;
  temperature: number;
  maxTokens?: number;
  timeoutMs?: number;
  batchSize?: number;
  batchConcurrency?: number;
  geminiThinkingBudget?: number;
}

export interface TransformedViolationResult {
  ruleId: string;
  explanation: string;
  detailedExplanation: string;
  recommendation: string;
  plainRecommendation: string;
  priorityScore: number;
  priority: "URGENT" | "HIGH" | "MEDIUM" | "LOW";
  factors: PriorityScoreFactors;
}
