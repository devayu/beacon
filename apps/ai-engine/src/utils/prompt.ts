import { Type, type Schema } from "@google/genai";
import { AccessibilityViolation } from "@beacon/db";
import { ViolationContext } from "../types";

const MAX_SAMPLE_NODES = 3;
const MAX_HTML_CHARS = 240;
const MAX_SUMMARY_CHARS = 240;

interface StoredNode {
  html?: string;
  target?: unknown[];
  failureSummary?: string;
  box?: { x: number; y: number; w: number; h: number; pw: number; ph: number };
  colorScheme?: "light" | "dark";
  checkData?: Record<string, unknown>;
}

function truncate(text: string | undefined, maxLen: number): string {
  if (!text) return "N/A";
  const compact = text.replace(/\s+/g, " ").trim();
  if (compact.length <= maxLen) return compact;
  return `${compact.slice(0, maxLen - 1)}…`;
}

function formatTarget(target: unknown[] | undefined): string {
  if (!Array.isArray(target) || target.length === 0) return "N/A";
  return target
    .map((t) => (Array.isArray(t) ? t.join(" >>> ") : String(t)))
    .join(" > ");
}

function selectRepresentativeNodes(nodes: StoredNode[]): StoredNode[] {
  if (nodes.length <= MAX_SAMPLE_NODES) return nodes;

  const picked: StoredNode[] = [];
  const seenKey = new Set<string>();

  for (const node of nodes) {
    const targetStr = formatTarget(node.target);
    const regionKey = `${node.colorScheme ?? "light"}:${targetStr.split(/[ >.#\[]/)[0]}`;
    if (!seenKey.has(regionKey)) {
      seenKey.add(regionKey);
      picked.push(node);
      if (picked.length >= MAX_SAMPLE_NODES) break;
    }
  }

  // Fill remaining slots with distinct nodes if all share one region
  for (const node of nodes) {
    if (picked.length >= MAX_SAMPLE_NODES) break;
    if (!picked.includes(node)) picked.push(node);
  }

  return picked;
}

export function buildBatchPrompt(
  violations: AccessibilityViolation[],
  context?: ViolationContext,
  cachedExplanationRuleIds?: Set<string>
): string {
  const viewportHeight = context?.viewport?.height ?? 1080;

  const contextInfo = context
    ? `PAGE CONTEXT:
- URL: ${context.url}
- Page Title: ${context.pageTitle || "Unknown"}
- Compliance Target: WCAG 2.2 ${context.complianceLevel || "AA"}
- Viewport: ${context.viewport?.width || 1920}x${viewportHeight}
- Industry: ${context.industry || "General"}${
        context.colorSchemesTested?.length
          ? `\n- Color Schemes Tested: ${context.colorSchemesTested.join(", ")}`
          : ""
      }`
    : "PAGE CONTEXT: Standard web page targeting WCAG 2.2 AA.";

  const violationsText = violations
    .map((violation, index) => {
      const nodes = (violation.nodes ?? []) as StoredNode[];
      const tags = context?.tagsByRule?.[violation.ruleId] ?? [];
      const aboveFoldCount = nodes.filter(
        (n) => typeof n.box?.y === "number" && n.box.y < viewportHeight
      ).length;
      const themes = Array.from(
        new Set(nodes.map((n) => n.colorScheme).filter(Boolean))
      );
      const samples = selectRepresentativeNodes(nodes)
        .map((n, i) => {
          const diag = n.checkData ? ` | data=${JSON.stringify(n.checkData)}` : "";
          const themeTag = n.colorScheme ? ` [${n.colorScheme}]` : "";
          const posTag =
            typeof n.box?.y === "number"
              ? ` (y=${n.box.y}px)`
              : "";
          return `  ${i + 1}.${themeTag}${posTag} selector=${truncate(formatTarget(n.target), 120)} | html=${truncate(n.html, MAX_HTML_CHARS)} | failure=${truncate(n.failureSummary, MAX_SUMMARY_CHARS)}${diag}`;
        })
        .join("\n");

      const needsExplanation = !cachedExplanationRuleIds?.has(violation.ruleId);

      return `[${index + 1}] ruleId: ${violation.ruleId}
- Impact: ${violation.impact}
- WCAG/Tags: ${tags.length > 0 ? tags.join(", ") : "unspecified"}
- Help: ${violation.help}
- Description: ${violation.description}
- Affected elements: ${nodes.length} (above-the-fold: ${aboveFoldCount}${themes.length > 0 ? `, themes: ${themes.join("+")}` : ""})
- needsExplanation: ${needsExplanation}
- Representative samples:
${samples || "  (none)"}`;
    })
    .join("\n\n");

  return `${contextInfo}

VIOLATIONS TO SCORE (${violations.length} total):
${violationsText}

Return one item in "results" per violation, matching each exact "ruleId".
If needsExplanation is false for a violation, return "" for explanation and detailedExplanation (they are already cached). Always provide fresh, page-specific factors, recommendation, and technicalRecommendation tailored to the exact HTML/check data above.`;
}

export function getSystemPrompt(): string {
  return `You are a senior web accessibility engineer scoring axe-core violations for prioritization and remediation.

Score each violation on 6 integer factors (1-10):
- impact: Severity of barrier to assistive-tech or disabled users (10=complete blocker, 1=minor)
- reach: Share of visitors affected, weighted higher for above-the-fold/header/nav/form controls (10=almost all users, 1=narrow edge case)
- frequency: Prevalence on the page/template given affected element count and placement (10=pervasive/document-wide, 1=isolated single element)
- legalRisk: WCAG 2.2 AA / ADA litigation exposure (10=WCAG Level A blocker, 7-9=WCAG AA failure, 2-5=best-practice only)
- reuseFactor: Leverage of fixing a shared component/token/layout (10=fixes site-wide component, 1=one-off element)
- effort: Ease of fix (10=trivial 1-line attribute/CSS fix, 1=major architectural rewrite)

Output guidelines:
- Keep every factor's "reasoning" crisp and concrete (<= 12 words).
- recommendation: 1 concise plain-English sentence for non-technical stakeholders.
- explanation: 1 short plain-English sentence on why this rule matters (or "" if needsExplanation is false).
- detailedExplanation: 2-3 sentences starting with a concrete real-world analogy, then the user impact (or "" if needsExplanation is false).
- technicalRecommendation: Concise, actionable fix referencing the exact offending HTML/colors/attributes from the samples with a short corrected code snippet.`;
}

const geminiFactorSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    score: { type: Type.INTEGER },
    reasoning: { type: Type.STRING },
  },
  required: ["score", "reasoning"],
};

export const GEMINI_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    results: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          ruleId: { type: Type.STRING },
          factors: {
            type: Type.OBJECT,
            properties: {
              impact: geminiFactorSchema,
              reach: geminiFactorSchema,
              frequency: geminiFactorSchema,
              legalRisk: geminiFactorSchema,
              reuseFactor: geminiFactorSchema,
              effort: geminiFactorSchema,
            },
            required: [
              "impact",
              "reach",
              "frequency",
              "legalRisk",
              "reuseFactor",
              "effort",
            ],
          },
          recommendation: { type: Type.STRING },
          explanation: { type: Type.STRING },
          detailedExplanation: { type: Type.STRING },
          technicalRecommendation: { type: Type.STRING },
        },
        required: [
          "ruleId",
          "factors",
          "recommendation",
          "explanation",
          "detailedExplanation",
          "technicalRecommendation",
        ],
      },
    },
  },
  required: ["results"],
};

const openAIFactorSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    score: { type: "integer" },
    reasoning: { type: "string" },
  },
  required: ["score", "reasoning"],
} as const;

export const OPENAI_RESPONSE_SCHEMA = {
  name: "violation_priority_scores",
  strict: true,
  schema: {
    type: "object",
    additionalProperties: false,
    properties: {
      results: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          properties: {
            ruleId: { type: "string" },
            factors: {
              type: "object",
              additionalProperties: false,
              properties: {
                impact: openAIFactorSchema,
                reach: openAIFactorSchema,
                frequency: openAIFactorSchema,
                legalRisk: openAIFactorSchema,
                reuseFactor: openAIFactorSchema,
                effort: openAIFactorSchema,
              },
              required: [
                "impact",
                "reach",
                "frequency",
                "legalRisk",
                "reuseFactor",
                "effort",
              ],
            },
            recommendation: { type: "string" },
            explanation: { type: "string" },
            detailedExplanation: { type: "string" },
            technicalRecommendation: { type: "string" },
          },
          required: [
            "ruleId",
            "factors",
            "recommendation",
            "explanation",
            "detailedExplanation",
            "technicalRecommendation",
          ],
        },
      },
    },
    required: ["results"],
  },
} as const;
