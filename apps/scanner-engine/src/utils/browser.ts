import { chromium, Browser, BrowserContext, Page, Request } from "playwright";
import { startPublicProxy } from "./public-proxy";
import { logger } from "@beacon/logger";
import { hostAllowed, matchesPath } from "@beacon/core";
import { BlockedError, ScanOptions } from "../types";

const MAX_SCANS_BEFORE_RECYCLE = 50;
const LOAD_STATE_WAIT_CAP_MS = 10000;
const FONTS_READY_CAP_MS = 2000;
const LAZY_SCROLL_MAX_STEPS = 5;

/** Loads a whole page, not something inside one. */
export function changesPage(request: Request) {
  if (!request.isNavigationRequest()) return false;
  try {
    return !request.frame().parentFrame();
  } catch {
    // A window that is only just opening has no frame yet, and asking throws.
    return true;
  }
}

export class BrowserManager {
  private proxy?: ReturnType<typeof startPublicProxy>;
  private browser: Browser | null = null;
  private launching: Promise<Browser> | null = null;
  private activeContexts = 0;
  private scansSinceLaunch = 0;

  /** A screen reader needs a real window, and the page's accessibility tree. */
  constructor(private forScreenReader = false) {}

  private async getBrowser(): Promise<Browser> {
    if (this.browser && this.browser.isConnected()) {
      return this.browser;
    }

    const production = process.env.NODE_ENV === "production";
    const proxy = production ? await (this.proxy ??= startPublicProxy()) : undefined;
    if (!this.launching) {
      this.launching = chromium
        .launch({
          headless: !this.forScreenReader,
          // Its banner would be read out along with the page.
          ignoreDefaultArgs: this.forScreenReader ? ["--enable-automation"] : undefined,
          proxy: proxy ? {server:proxy.server, bypass:"<-loopback>"} : undefined,
          args: [
            ...(production ? ["--disable-quic","--force-webrtc-ip-handling-policy=disable_non_proxied_udp"] : []),
            ...(this.forScreenReader ? ["--force-renderer-accessibility", "--disable-gpu", "--disable-infobars", "--hide-scrollbars"] : []),
            "--disable-dev-shm-usage",
            "--disable-background-timer-throttling",
            "--disable-backgrounding-occluded-windows",
            "--disable-renderer-backgrounding",
          ],
        })
        .then((browser) => {
          this.browser = browser;
          this.scansSinceLaunch = 0;
          browser.on("disconnected", () => {
            if (this.browser === browser) {
              this.browser = null;
            }
          });
          return browser;
        })
        .finally(() => {
          this.launching = null;
        });
    }

    return this.launching;
  }

  async createContext(
    options: ScanOptions
  ): Promise<{ browser: Browser; context: BrowserContext; page: Page }> {
    const browser = await this.getBrowser();
    const initialColorScheme =
      options.colorScheme === "dark"
        ? "dark"
        : options.colorScheme === "no-preference"
          ? "no-preference"
          : "light";

    const context = await browser.newContext({
      viewport: options.viewport || { width: 1920, height: 1080 },
      userAgent: options.userAgent,
      ...(options.touch ? { hasTouch: true, isMobile: true, deviceScaleFactor: 2 } : {}),
      storageState: options.storageState,
      acceptDownloads: !this.forScreenReader,
      // A service worker answers requests before the checks below see them.
      serviceWorkers: options.site || this.forScreenReader ? "block" : "allow",
      colorScheme: initialColorScheme,
      reducedMotion: options.reducedMotion || "reduce",
    });

    this.activeContexts++;
    this.scansSinceLaunch++;

    // Pre-inject localStorage before navigation so we avoid a full page.reload()
    if (options.localStorage && Object.keys(options.localStorage).length > 0) {
      await context.addInitScript((storage) => {
        try {
          Object.entries(storage).forEach(([key, value]) => {
            window.localStorage.setItem(key, value);
          });
        } catch {
          // Ignore opaque origin / storage access errors
        }
      }, options.localStorage);
    }

    if (options.site) {
      const { approved, headers } = options.site;
      const extra = Object.keys(headers).length > 0;
      await context.route("**/*", async (route) => {
        const request = route.request();
        const url = new URL(request.url());
        const ours = !url.host || hostAllowed(url.host, approved);
        // Third-party assets may load, but the page itself stays on the site.
        if (!ours && changesPage(request))
          return route.abort("blockedbyclient");
        return route.continue(
          ours && extra ? { headers: { ...request.headers(), ...headers } } : undefined,
        );
      });
    }

    const page = await context.newPage();
    return { browser, context, page };
  }

  /** @deprecated Use createContext/closeContext for concurrency-safe browser pooling. */
  async createBrowser(
    options: ScanOptions
  ): Promise<{ browser: Browser; context: BrowserContext; page: Page }> {
    return this.createContext(options);
  }

  async setupPage(
    page: Page,
    context: BrowserContext,
    url: string,
    options: ScanOptions
  ): Promise<void> {
    const { timeout = 60000, waitUntil } = options;

    if (options.cookies && options.cookies.length > 0) {
      await context.addCookies(
        options.cookies.map((cookie) => ({
          ...cookie,
          url,
        }))
      );
    }

    logger.info(`Scanning: ${url}`);

    let response;
    if (waitUntil && waitUntil !== "domcontentloaded") {
      response = await page.goto(url, { waitUntil, timeout });
    } else {
      // Fast navigation with bounded load + font settle so fast pages don't stall
      // and bloated third-party pixels can't hang the scan for the full timeout.
      response = await page.goto(url, { waitUntil: "domcontentloaded", timeout });
      await page
        .waitForLoadState("load", {
          timeout: Math.min(timeout, LOAD_STATE_WAIT_CAP_MS),
        })
        .catch(() => {
          logger.debug(`Bounded load wait elapsed for ${url}, proceeding`);
        });
    }

    const status = response?.status() ?? 200;
    if (status === 401 || status === 403)
      throw new BlockedError(`The page refused access (${status}).`);
    // Server trouble may pass, so those are retried.
    if (status >= 500 || status === 429) throw new Error(`The page returned an error (${status}).`);
    if (status >= 400) throw new BlockedError(`The page returned an error (${status}).`, "FAILED");
    await this.waitForPageSettle(page);
    await this.checkArrival(page, url, options.site?.loginPath);
  }

  /** A sign-in screen must never be scored as the page behind it. */
  async checkArrival(page: Page, requested: string, loginPath?: string | null) {
    const wanted = new URL(requested);
    const actual = new URL(page.url());
    const clean = (path: string) => path.replace(/\/$/, "");
    if (actual.host === wanted.host && clean(actual.pathname) === clean(wanted.pathname)) return;
    const login =
      (loginPath && matchesPath(actual.pathname, loginPath)) ||
      (await page.locator('input[type="password"]:visible').count()) > 0;
    if (login) throw new BlockedError("The page sent Beacon to a sign-in screen.");
  }

  async waitForPageSettle(page: Page): Promise<void> {
    // Wait for web fonts (bounded) so contrast and layout boxes are accurate.
    await Promise.race([
      page
        .evaluate(() => document.fonts?.ready.then(() => undefined))
        .catch(() => undefined),
      new Promise((resolve) => setTimeout(resolve, FONTS_READY_CAP_MS)),
    ]);

    // Trigger eager decode / lazy section settlement for tall pages so pw/ph
    // match the final full-page screenshot height (prevents pin drift).
    try {
      await page.evaluate(async (maxSteps) => {
        const vh = window.innerHeight || 1080;
        const sh = document.documentElement.scrollHeight;
        if (sh > vh * 1.2) {
          const steps = Math.min(maxSteps, Math.ceil(sh / vh));
          for (let i = 1; i <= steps; i++) {
            window.scrollTo(0, Math.min(i * vh, sh));
            await new Promise((r) => requestAnimationFrame(() => r(undefined)));
          }
          window.scrollTo(0, 0);
        }
        await new Promise((r) =>
          requestAnimationFrame(() => requestAnimationFrame(() => r(undefined)))
        );
      }, LAZY_SCROLL_MAX_STEPS);
    } catch {
      // Non-fatal if page navigated or restricted scrolling
    }
  }

  async closeContext(context: BrowserContext): Promise<void> {
    try {
      await context.close();
    } finally {
      this.activeContexts = Math.max(0, this.activeContexts - 1);
    }

    // Recycle long-lived browser process once idle after N scans to bound RAM
    if (
      this.activeContexts === 0 &&
      this.scansSinceLaunch >= MAX_SCANS_BEFORE_RECYCLE &&
      this.browser
    ) {
      await this.closeBrowser();
    }
  }

  async closeBrowser(): Promise<void> {
    const proxy = this.proxy;
    this.proxy = undefined;
    const browser = this.browser;
    this.browser = null;
    this.scansSinceLaunch = 0;
    if (browser) {
      await browser.close().catch(() => undefined);
    }
    if (proxy) (await proxy).close();
  }
}
