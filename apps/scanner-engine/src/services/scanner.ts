import { AxeBuilder } from "@axe-core/playwright";
import type { Page } from "playwright";
import { ScanOptions, ScanResult, AccessibilityViolation } from "../types";
import { BrowserManager } from "../utils/browser";
import { ScreenshotManager, ScreenshotPaths } from "../utils/screenshot";
import { ReportManager } from "../utils/report";
import { DarkModeDetector } from "../utils/dark-mode";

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

  async scan(
    url: string,
    jobId: string,
    options: ScanOptions = {}
  ): Promise<ScanResult> {
    const {
      timeout = 60000,
      waitUntil = "domcontentloaded",
      includeSelectors = [],
      excludeSelectors = [],
      disableRules = [],
      tags = [
        "wcag2a",
        "wcag2aa",
        "wcag21aa",
        "best-practice",
        "wcag22aa",
        "wcag2aaa",
      ],
      screenshot = true,
      highlightViolations = true,
      outputDir = "./accessibility-reports",
    } = options;

    const { context, page } = await this.browserManager.createBrowser(options);

    try {
      await this.browserManager.setupPage(page, context, url, options);

      const axeBuilder = new AxeBuilder({ page });

      if (disableRules.length > 0) {
        axeBuilder.disableRules(disableRules);
      }

      axeBuilder.withTags(tags);

      if (includeSelectors.length > 0 || excludeSelectors.length > 0) {
        if (includeSelectors.length > 0) {
          axeBuilder.include(includeSelectors);
        }
        if (excludeSelectors.length > 0) {
          axeBuilder.exclude(excludeSelectors);
        }
      }

      const results = await axeBuilder.analyze();
      const violations = this.normalizeViolations(results.violations);
      await this.attachBoxes(page, violations);

      let screenshotPaths: ScreenshotPaths = {};
      if (screenshot) {
        const possibleViolations =
          results.incomplete as AccessibilityViolation[];

        screenshotPaths = await this.screenshotManager.takeScreenshots(
          page,
          jobId,
          outputDir,
          violations,
          possibleViolations,
          highlightViolations
        );
      }

      const userAgentString = await page.evaluate(() => navigator.userAgent);
      const viewport = options.viewport || { width: 1920, height: 1080 };

      const scanResult: ScanResult = {
        url,
        timestamp: new Date().toISOString(),
        violations,
        possibleViolations: results.incomplete as AccessibilityViolation[],
        passes: results.passes.length,
        incomplete: results.incomplete.length,
        inapplicable: results.inapplicable.length,
        testEnvironment: {
          userAgent: userAgentString,
          viewport,
        },
        screenshotPaths,
      };

      return scanResult;
    } finally {
      await this.browserManager.closeBrowser();
    }
  }

  async scanMultiple(
    urls: string[],
    jobId: string,
    options: ScanOptions = {}
  ): Promise<ScanResult[]> {
    const results: ScanResult[] = [];

    console.log(`🚀 Starting scan of ${urls.length} URLs`);

    for (let i = 0; i < urls.length; i++) {
      const url = urls[i];
      console.log(`Progress: ${i + 1}/${urls.length}`);

      try {
        const result = await this.scan(url, jobId, options);
        results.push(result);
      } catch (error) {
        console.error(`❌ Failed to scan ${url}:`, error);
      }

      // Small delay between requests
      if (i < urls.length - 1) {
        await new Promise((resolve) => setTimeout(resolve, 1000));
      }
    }

    return results;
  }

  async runScan(
    url: string,
    jobId: string,
    options: ScanOptions = {}
  ): Promise<ScanResult> {
    console.log("🔍 Detecting dark mode implementation...");
    const darkModeInfo = await this.darkModeDetector.detectDarkModeMethod(url);

    console.log("Dark mode detection results:", darkModeInfo);

    const smartOptions = this.darkModeDetector.buildSmartDarkModeOptions(
      darkModeInfo,
      options
    );

    console.log("🌙 Running scan with smart dark mode detection...");
    return this.scan(url, jobId, smartOptions);
  }

  generateReport(results: ScanResult[], outputPath?: string) {
    return this.reportManager.generateReport(results, outputPath);
  }

  printSummary(results: ScanResult[]): void {
    this.reportManager.printSummary(results);
  }

  /** Record where each failing element sits so the app can pin it on the capture. */
  private async attachBoxes(
    page: Page,
    violations: AccessibilityViolation[]
  ): Promise<void> {
    const targets = violations.map((v) => v.nodes.map((n) => n.target));
    try {
      const boxes = await page.evaluate((targets) => {
        const doc = document.documentElement;
        const pw = Math.max(doc.scrollWidth, document.body?.scrollWidth ?? 0);
        const ph = Math.max(doc.scrollHeight, document.body?.scrollHeight ?? 0);
        return targets.map((nodes) =>
          nodes.map((target) => {
            // Nested targets point into iframes or shadow roots; skip those.
            if (target.length !== 1 || typeof target[0] !== "string") return null;
            try {
              const el = document.querySelector(target[0]);
              if (!el) return null;
              const r = el.getBoundingClientRect();
              if (!r.width && !r.height) return null;
              return {
                x: Math.round(r.left + window.scrollX),
                y: Math.round(r.top + window.scrollY),
                w: Math.round(r.width),
                h: Math.round(r.height),
                pw,
                ph,
              };
            } catch {
              return null;
            }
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
      console.warn("Could not measure violation elements", error);
    }
  }

  private normalizeViolations(violations: any[]): AccessibilityViolation[] {
    return violations.map((v: any) => ({
      id: v.id,
      impact: v.impact,
      description: v.description,
      help: v.help,
      helpUrl: v.helpUrl,
      nodes: v.nodes.map((n: any) => ({
        html: n.html,
        target: n.target,
        failureSummary: n.failureSummary,
      })),
    }));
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
