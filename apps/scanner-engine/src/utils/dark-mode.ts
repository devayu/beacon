import { chromium, Page } from "playwright";
import { DarkModeInfo, ScanOptions } from "../types";

interface VisualSignature {
  htmlBg: string;
  htmlColor: string;
  htmlScheme: string;
  bodyBg: string;
  bodyColor: string;
  sampleColors: string[];
  hasDarkMediaRule: boolean;
}

export class DarkModeDetector {
  /**
   * Fast, in-page detection of whether the already-loaded page actually reacts
   * to `prefers-color-scheme: dark`. Avoids launching a second Chromium process
   * and avoids mutating unrelated localStorage/cookie keys.
   *
   * When this returns `true`, the page is already left in emulated dark mode
   * and ready for a dark-mode axe pass. When `false`, light mode is restored.
   */
  async activateDarkModeIfSupported(page: Page): Promise<boolean> {
    const before = await this.readVisualSignature(page);

    await page.emulateMedia({ colorScheme: "dark" });
    await page.evaluate(
      () =>
        new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
        )
    );

    const after = await this.readVisualSignature(page);

    const visualsChanged =
      before.htmlBg !== after.htmlBg ||
      before.htmlColor !== after.htmlColor ||
      before.bodyBg !== after.bodyBg ||
      before.bodyColor !== after.bodyColor ||
      before.sampleColors.some((val, idx) => val !== after.sampleColors[idx]);

    if (before.hasDarkMediaRule || visualsChanged) {
      return true;
    }

    // Light-only site: restore light mode so no dark-mode pass is wasted.
    await page.emulateMedia({ colorScheme: "light" });
    return false;
  }

  private async readVisualSignature(page: Page): Promise<VisualSignature> {
    return page.evaluate(() => {
      const htmlStyle = getComputedStyle(document.documentElement);
      const bodyStyle = document.body ? getComputedStyle(document.body) : null;

      let hasDarkMediaRule = Boolean(
        document.querySelector('picture source[media*="prefers-color-scheme"]')
      );

      if (!hasDarkMediaRule) {
        const checkRules = (rules: CSSRuleList): boolean => {
          for (let i = 0; i < rules.length; i++) {
            const rule = rules[i];
            if (
              rule instanceof CSSMediaRule &&
              /prefers-color-scheme\s*:\s*dark/i.test(rule.conditionText || "")
            ) {
              return true;
            }
            if ("cssRules" in rule && (rule as CSSGroupingRule).cssRules) {
              if (checkRules((rule as CSSGroupingRule).cssRules)) return true;
            }
          }
          return false;
        };

        for (const sheet of Array.from(document.styleSheets)) {
          try {
            if (sheet.cssRules && checkRules(sheet.cssRules)) {
              hasDarkMediaRule = true;
              break;
            }
          } catch {
            // Cross-origin stylesheet; visual diff check below handles it
          }
        }
      }

      const sampleNodes = Array.from(
        document.querySelectorAll("header, main, nav, h1, p, a, button")
      ).slice(0, 20);
      const sampleColors = sampleNodes.map((el) => {
        const s = getComputedStyle(el);
        return `${s.color}|${s.backgroundColor}`;
      });

      return {
        htmlBg: htmlStyle.backgroundColor,
        htmlColor: htmlStyle.color,
        htmlScheme: htmlStyle.colorScheme,
        bodyBg: bodyStyle?.backgroundColor ?? "",
        bodyColor: bodyStyle?.color ?? "",
        sampleColors,
        hasDarkMediaRule,
      };
    });
  }

  /**
   * Standalone helper preserved for backwards-compatible exports.
   * Properly inspects CSS `@media (prefers-color-scheme: dark)` rules.
   */
  async detectDarkModeMethod(url: string): Promise<DarkModeInfo> {
    const browser = await chromium.launch({ headless: true });
    const page = await browser.newPage();

    try {
      await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30000 });
      const sig = await this.readVisualSignature(page);

      const darkModeInfo = await page.evaluate((hasDarkMediaRule) => {
        const methods: DarkModeInfo = {
          cssMediaQuery: hasDarkMediaRule,
          localStorage: Object.keys(localStorage).filter(
            (key) =>
              key.toLowerCase().includes("theme") ||
              key.toLowerCase().includes("dark") ||
              key.toLowerCase().includes("mode")
          ),
          cookies: document.cookie
            .split(";")
            .filter(
              (cookie) =>
                cookie.toLowerCase().includes("theme") ||
                cookie.toLowerCase().includes("dark") ||
                cookie.toLowerCase().includes("mode")
            ),
          dataAttributes: Array.from(
            document.querySelectorAll("[data-theme], [data-dark], [data-mode]")
          ).map((el) => ({
            tag: el.tagName,
            attribute:
              el.getAttribute("data-theme") ||
              el.getAttribute("data-dark") ||
              el.getAttribute("data-mode"),
          })),
          bodyClasses: Array.from(document.body?.classList ?? []).filter(
            (cls) => cls.includes("dark") || cls.includes("theme")
          ),
          htmlClasses: Array.from(document.documentElement.classList).filter(
            (cls) => cls.includes("dark") || cls.includes("theme")
          ),
        };

        return methods;
      }, sig.hasDarkMediaRule);

      return darkModeInfo;
    } finally {
      await browser.close();
    }
  }

  buildSmartDarkModeOptions(
    darkModeInfo: DarkModeInfo,
    baseOptions: ScanOptions
  ): ScanOptions {
    const smartOptions: ScanOptions = { ...baseOptions };
    if (!smartOptions.colorScheme) {
      smartOptions.colorScheme = darkModeInfo.cssMediaQuery ? "both" : "light";
    }
    return smartOptions;
  }
}
