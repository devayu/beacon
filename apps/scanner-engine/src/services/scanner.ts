import { AxeBuilder } from "@axe-core/playwright";
import type { Page } from "playwright";
import { logger } from "@beacon/logger";
import { config } from "../config";
import {
  ScanOptions,
  ScreenshotPaths,
  ScanResult,
  AccessibilityViolation,
  ViolationNode,
} from "../types";
import { BrowserManager } from "../utils/browser";
import { ScreenshotManager } from "../utils/screenshot";
import { ReportManager } from "../utils/report";
import { DarkModeDetector } from "../utils/dark-mode";

const CHECK_DATA_KEYS = new Set([
  "contrastRatio",
  "expectedContrastRatio",
  "fgColor",
  "bgColor",
  "fontSize",
  "fontWeight",
  "messageKey",
  "minSize",
  "width",
  "height",
]);

export class AccessibilityScanner {
  private browserManager: BrowserManager;
  private screenshotManager: ScreenshotManager;
  private reportManager: ReportManager;
  private darkModeDetector: DarkModeDetector;

  constructor() {
    this.browserManager = new BrowserManager();
    this.screenshotManager = new ScreenshotManager();
    this.reportManager = new ReportManager();
    this.darkModeDetector = new DarkModeDetector();
  }

  private buildAxe(page: Page, options: {
    tags: string[];
    disableRules: string[];
    includeSelectors: string[];
    excludeSelectors: string[];
  }): AxeBuilder {
    const axeBuilder = new AxeBuilder({ page });

    if (options.disableRules.length > 0) {
      axeBuilder.disableRules(options.disableRules);
    }

    axeBuilder.withTags(options.tags);

    if (options.includeSelectors.length > 0) {
      axeBuilder.include(options.includeSelectors);
    }
    if (options.excludeSelectors.length > 0) {
      axeBuilder.exclude(options.excludeSelectors);
    }

    return axeBuilder;
  }

  async scan(
    url: string,
    jobId: string,
    options: ScanOptions = {},
    checkpoint?: () => Promise<unknown>
  ): Promise<ScanResult> {
    const {
      includeSelectors = [],
      excludeSelectors = [],
      disableRules = [],
      tags = config.scanner.defaultTags,
      screenshot = true,
      highlightViolations = true,
      inMemoryScreenshots = false,
      outputDir = config.scanner.defaultOutputDir,
      colorScheme = "both",
    } = options;

    const { context, page } = await this.browserManager.createContext({
      ...options,
      colorScheme,
    });

    try {
      await this.browserManager.setupPage(page, context, url, options);

      await checkpoint?.();
      const axeOpts = { tags, disableRules, includeSelectors, excludeSelectors };
      const primaryScheme: "light" | "dark" =
        colorScheme === "dark" ? "dark" : "light";
      const colorSchemesTested: Array<"light" | "dark"> = [primaryScheme];

      const primaryResults = await this.buildAxe(page, axeOpts).analyze();
      let violations = this.normalizeViolations(
        primaryResults.violations,
        colorScheme === "both" ? "light" : primaryScheme
      );
      const possibleViolations = this.normalizeViolations(
        primaryResults.incomplete,
        primaryScheme
      );

      await this.attachBoxes(page, violations);
      if (screenshot && highlightViolations && possibleViolations.length > 0) {
        await this.attachBoxes(page, possibleViolations);
      }

      // Dual-theme check on the same already-loaded page (0 extra navigations).
      // Only runs a dark-mode axe pass if the page actually reacts to
      // prefers-color-scheme: dark.
      if (colorScheme === "both") {
        const supportsDark =
          await this.darkModeDetector.activateDarkModeIfSupported(page);

        if (supportsDark) {
          colorSchemesTested.push("dark");
          await checkpoint?.();
          const darkResults = await this.buildAxe(page, axeOpts).analyze();
          const darkViolations = this.normalizeViolations(
            darkResults.violations,
            "dark"
          );
          await this.attachBoxes(page, darkViolations);
          violations = this.mergeDarkModeViolations(violations, darkViolations);

          // Restore primary light theme before taking page capture
          await page.emulateMedia({ colorScheme: "light" });
          await page.evaluate(
            () =>
              new Promise<void>((resolve) =>
                requestAnimationFrame(() => resolve())
              )
          );
        }
      }

      await checkpoint?.();
      let screenshotPaths: ScreenshotPaths = {};
      if (screenshot) {
        screenshotPaths = await this.screenshotManager.takeScreenshots(
          page,
          jobId,
          outputDir,
          violations,
          possibleViolations,
          highlightViolations,
          inMemoryScreenshots
        );
      }

      const envInfo = await page.evaluate(() => ({
        userAgent: navigator.userAgent,
        pageTitle: document.title || undefined,
        favicon: Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel~="icon"], link[rel="apple-touch-icon"]'))
          .find((link) => link.href.startsWith(location.origin + "/"))?.href,
      }));
      const viewport = options.viewport || config.scanner.defaultViewport;

      return {
        url,
        timestamp: new Date().toISOString(),
        violations,
        possibleViolations,
        passes: primaryResults.passes.length,
        incomplete: primaryResults.incomplete.length,
        inapplicable: primaryResults.inapplicable.length,
        testEnvironment: {
          userAgent: envInfo.userAgent,
          viewport,
          pageTitle: envInfo.pageTitle,
          favicon: envInfo.favicon,
          colorSchemesTested,
        },
        screenshotPaths,
      };
    } finally {
      await this.browserManager.closeContext(context);
    }
  }

  async scanMultiple(
    urls: string[],
    jobId: string,
    options: ScanOptions = {}
  ): Promise<ScanResult[]> {
    const results: ScanResult[] = [];

    logger.info(`Starting scan of ${urls.length} URLs`);

    for (let i = 0; i < urls.length; i++) {
      const url = urls[i];
      logger.info(`Progress: ${i + 1}/${urls.length}`);

      try {
        const result = await this.scan(url, jobId, options);
        results.push(result);
      } catch (error) {
        logger.error(`Failed to scan ${url}:`, error);
      }
    }

    return results;
  }

  /**
   * Runs a full accessibility scan in a single browser context, testing both
   * light and dark color schemes when the page supports dark mode.
   */
  async runScan(
    url: string,
    jobId: string,
    options: ScanOptions = {},
    checkpoint?: () => Promise<unknown>
  ): Promise<ScanResult> {
    return this.scan(url, jobId, {
      colorScheme: "both",
      ...options,
    }, checkpoint);
  }

  async close(): Promise<void> {
    await this.browserManager.closeBrowser();
  }

  generateReport(results: ScanResult[], outputPath?: string) {
    return this.reportManager.generateReport(results, outputPath);
  }

  printSummary(results: ScanResult[]): void {
    this.reportManager.printSummary(results);
  }

  private mergeDarkModeViolations(
    lightViolations: AccessibilityViolation[],
    darkViolations: AccessibilityViolation[]
  ): AccessibilityViolation[] {
    if (darkViolations.length === 0) return lightViolations;

    const byRule = new Map<string, AccessibilityViolation>();
    for (const v of lightViolations) {
      byRule.set(v.id, { ...v, nodes: [...v.nodes] });
    }

    const impactRank: Record<AccessibilityViolation["impact"], number> = {
      minor: 1,
      moderate: 2,
      serious: 3,
      critical: 4,
    };

    for (const darkV of darkViolations) {
      const existing = byRule.get(darkV.id);
      if (!existing) {
        byRule.set(darkV.id, {
          ...darkV,
          nodes: darkV.nodes.map((n) => ({
            ...n,
            colorScheme: "dark",
            failureSummary: n.failureSummary
              ? `[Dark mode] ${n.failureSummary}`
              : "[Dark mode]",
          })),
        });
        continue;
      }

      if (impactRank[darkV.impact] > impactRank[existing.impact]) {
        existing.impact = darkV.impact;
      }

      const existingTargets = new Set(
        existing.nodes.map((n) => JSON.stringify(n.target))
      );

      for (const darkNode of darkV.nodes) {
        const key = JSON.stringify(darkNode.target);
        if (!existingTargets.has(key)) {
          existingTargets.add(key);
          existing.nodes.push({
            ...darkNode,
            colorScheme: "dark",
            failureSummary: darkNode.failureSummary
              ? `[Dark mode] ${darkNode.failureSummary}`
              : "[Dark mode]",
          });
        }
      }
    }

    return Array.from(byRule.values());
  }

  /**
   * Record where each failing element sits so the app can pin it on the capture
   * and render non-invasive highlight overlays. Resolves standard selectors,
   * Shadow DOM chains, and same-origin iframes.
   */
  private async attachBoxes(
    page: Page,
    violations: AccessibilityViolation[]
  ): Promise<void> {
    if (violations.length === 0) return;

    const targets = violations.map((v) => v.nodes.map((n) => n.target));
    try {
      const boxes = await page.evaluate((targets) => {
        const doc = document.documentElement;
        const pw = Math.max(doc.scrollWidth, document.body?.scrollWidth ?? 0);
        const ph = Math.max(doc.scrollHeight, document.body?.scrollHeight ?? 0);

        const resolveTarget = (
          target: unknown
        ): { rect: DOMRect; offsetX: number; offsetY: number } | null => {
          if (!Array.isArray(target) || target.length === 0) return null;

          // Flatten nested shadow-DOM selector arrays axe-core may produce
          const steps: string[] = [];
          for (const part of target) {
            if (typeof part === "string") {
              steps.push(part);
            } else if (Array.isArray(part)) {
              for (const sub of part) {
                if (typeof sub === "string") steps.push(sub);
              }
            }
          }
          if (steps.length === 0) return null;

          let root: Document | ShadowRoot = document;
          let offsetX = 0;
          let offsetY = 0;
          let el: Element | null = null;

          for (let i = 0; i < steps.length; i++) {
            const selector = steps[i];
            try {
              el = root.querySelector(selector);
            } catch {
              return null;
            }
            if (!el) return null;

            if (i < steps.length - 1) {
              if (el.shadowRoot) {
                root = el.shadowRoot;
              } else if (el.tagName === "IFRAME") {
                try {
                  const frameDoc: Document | null = (
                    el as HTMLIFrameElement
                  ).contentDocument;
                  if (!frameDoc) return null;
                  const frameRect = el.getBoundingClientRect();
                  offsetX += frameRect.left;
                  offsetY += frameRect.top;
                  root = frameDoc;
                } catch {
                  // Cross-origin iframe
                  return null;
                }
              } else {
                return null;
              }
            }
          }

          if (!el) return null;
          return { rect: el.getBoundingClientRect(), offsetX, offsetY };
        };

        return targets.map((nodes) =>
          nodes.map((target) => {
            const resolved = resolveTarget(target);
            if (!resolved) return null;
            const { rect: r, offsetX, offsetY } = resolved;
            if (!r.width && !r.height) return null;
            return {
              x: Math.round(r.left + offsetX + window.scrollX),
              y: Math.round(r.top + offsetY + window.scrollY),
              w: Math.round(r.width),
              h: Math.round(r.height),
              pw,
              ph,
            };
          })
        );
      }, targets);

      violations.forEach((v, i) =>
        v.nodes.forEach((n, j) => {
          const box = boxes[i]?.[j];
          if (box) n.box = box;
        })
      );
    } catch (error) {
      logger.warn("Could not measure violation elements", error);
    }
  }

  private extractCheckData(node: any): Record<string, unknown> | undefined {
    const checks = [
      ...(Array.isArray(node.any) ? node.any : []),
      ...(Array.isArray(node.all) ? node.all : []),
      ...(Array.isArray(node.none) ? node.none : []),
    ];

    const data: Record<string, unknown> = {};
    for (const check of checks) {
      if (!check?.data || typeof check.data !== "object") continue;
      for (const [k, v] of Object.entries(check.data)) {
        if (CHECK_DATA_KEYS.has(k) && v !== undefined && v !== null) {
          data[k] = v;
        }
      }
    }

    return Object.keys(data).length > 0 ? data : undefined;
  }

  private normalizeViolations(
    violations: any[],
    colorScheme?: "light" | "dark"
  ): AccessibilityViolation[] {
    return violations.map((v: any) => {
      const rawImpact = typeof v.impact === "string" ? v.impact.toLowerCase() : "minor";
      const impact: AccessibilityViolation["impact"] =
        rawImpact === "critical" ||
        rawImpact === "serious" ||
        rawImpact === "moderate" ||
        rawImpact === "minor"
          ? rawImpact
          : "minor";

      const nodes: ViolationNode[] = (v.nodes || []).map((n: any) => {
        const checkData = this.extractCheckData(n);
        const node: ViolationNode = {
          html: n.html ?? "",
          target: Array.isArray(n.target) ? n.target : [],
          failureSummary: n.failureSummary ?? "",
        };
        if (colorScheme) node.colorScheme = colorScheme;
        if (checkData) node.checkData = checkData;
        return node;
      });

      return {
        id: v.id,
        impact,
        description: v.description ?? "",
        help: v.help ?? "",
        helpUrl: v.helpUrl ?? "",
        tags: Array.isArray(v.tags) ? v.tags : undefined,
        nodes,
      };
    });
  }
}

export function generateReport(results: ScanResult[], outputPath?: string) {
  const reportManager = new ReportManager();
  return reportManager.generateReport(results, outputPath);
}

export function printSummary(results: ScanResult[]): void {
  const reportManager = new ReportManager();
  reportManager.printSummary(results);
}

export async function detectDarkModeMethod(url: string) {
  const detector = new DarkModeDetector();
  return detector.detectDarkModeMethod(url);
}

export * from "../types";
