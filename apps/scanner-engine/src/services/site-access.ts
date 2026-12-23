import type { Page } from "playwright";
import { prisma, type AuthProfile, type Environment } from "@beacon/db";
import {
  isStandard,
  isViewport,
  matchesPath,
  standards,
  stepsSchema,
  viewports,
} from "@beacon/core";
import { open, scopes, seal } from "@beacon/core/build/vault";
import { BlockedError, type ScanOptions, type StorageState } from "../types";
import type { BrowserManager } from "../utils/browser";
import { locate, runStep } from "./run-steps";

type Profile = AuthProfile & { environment: Environment };
const readSealed = (
  value: string | null,
  scope: string,
): Record<string, string> => (value ? JSON.parse(open(value, scope)) : {});

export const environmentVariables = (env: Environment | null) =>
  env ? readSealed(env.variables, scopes.variables(env.id)) : {};

/** Everything a page load in this environment needs, and is limited to. */
export function siteOptions(
  env: Environment | null,
  options: {
    host?: string;
    baseUrl?: string | null;
    loginPath?: string | null;
    signedIn?: boolean;
  } = {},
): Pick<ScanOptions, "site" | "maskSelectors"> {
  if (!env && !options.baseUrl) return {};
  const base = new URL(options.baseUrl || env!.baseUrl);
  return {
    site: {
      approved: [
        base.host,
        options.host,
        env && new URL(env.baseUrl).host,
        ...(env?.approvedDomains ?? []),
      ].filter((host): host is string => !!host),
      headers: env ? readSealed(env.headers, scopes.headers(env.id)) : {},
      loginPath: options.loginPath,
    },
    maskSelectors: [
      "[data-beacon-mask]",
      ...(options.signedIn ? ['input[type="password"]'] : []),
      ...(env?.maskSelectors ?? []),
    ],
  };
}

export const viewportOptions = (
  name: string,
): Pick<ScanOptions, "viewport" | "touch"> => {
  const { width, height } = viewports[isViewport(name) ? name : "desktop"];
  return {
    viewport: { width, height },
    touch: name === "mobile" || name === "tablet",
  };
};

export const standardTags = (name: string) => [
  ...standards[isStandard(name) ? name : "wcag22-aa"].tags,
  "best-practice",
];

/** Signs in once per profile and shares the result between scans. */
export class SessionKeeper {
  private signingIn = new Map<string, Promise<StorageState>>();

  constructor(private browser: BrowserManager) {}

  /** Never falls back to a signed-out scan. */
  async session(profileId: string): Promise<StorageState | undefined> {
    const profile = await prisma.authProfile.findUnique({
      where: { id: profileId },
      include: { environment: true },
    });
    if (!profile) throw new BlockedError("The test profile was removed.");
    if (profile.status !== "VERIFIED")
      throw new BlockedError(
        `The “${profile.name}” profile isn’t verified. Check it under Environments.`,
      );
    if (profile.method === "NONE") return undefined;
    if (
      profile.session &&
      profile.sessionExpiresAt &&
      profile.sessionExpiresAt.getTime() > Date.now() + 60_000
    )
      return JSON.parse(open(profile.session, scopes.session(profile.id)));
    try {
      return await this.signIn(profile);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Sign-in failed.";
      await prisma.authProfile.updateMany({
        where: { id: profile.id, revision: profile.revision },
        data: {
          status: "FAILED",
          error: message,
          checkedAt: new Date(),
          session: null,
        },
      });
      throw new BlockedError(
        `Sign-in with “${profile.name}” failed. ${message}`,
      );
    }
  }

  async forget(profileId: string) {
    await prisma.authProfile.updateMany({
      where: { id: profileId },
      data: { session: null, sessionExpiresAt: null },
    });
  }

  /** Proves that a profile works before any scan relies on it. */
  async check(profileId: string) {
    const profile = await prisma.authProfile.findUnique({
      where: { id: profileId },
      include: { environment: true },
    });
    if (!profile || profile.status === "REVOKED") return;
    // Credentials that changed meanwhile get their own check.
    const where = { id: profile.id, revision: profile.revision };
    try {
      await this.signIn(profile);
      await prisma.authProfile.updateMany({
        where,
        data: { status: "VERIFIED", error: null, checkedAt: new Date() },
      });
    } catch (error) {
      await prisma.authProfile.updateMany({
        where,
        data: {
          status: "FAILED",
          error:
            error instanceof Error
              ? error.message.slice(0, 500)
              : "Sign-in failed.",
          checkedAt: new Date(),
          session: null,
        },
      });
    }
  }

  private signIn(profile: Profile) {
    const key = `${profile.id}:${profile.revision}`;
    let running = this.signingIn.get(key);
    if (!running) {
      running = this.start(profile).finally(() => this.signingIn.delete(key));
      this.signingIn.set(key, running);
    }
    return running;
  }

  private async start(profile: Profile): Promise<StorageState> {
    const env = profile.environment;
    const secret = readSealed(profile.secret, scopes.credentials(profile.id));
    const { site } = siteOptions(env);
    const { context, page } = await this.browser.createContext({
      site,
      storageState:
        profile.method === "SESSION"
          ? JSON.parse(secret.state ?? "{}")
          : undefined,
    });
    page.setDefaultTimeout(10_000);
    try {
      const go = async (path: string) => {
        const response = await page
          .goto(new URL(path, env.baseUrl).href, {
            waitUntil: "domcontentloaded",
            timeout: 30_000,
          })
          .catch(() => {
            throw new Error(`${path} didn’t open.`);
          });
        if ((response?.status() ?? 200) >= 400)
          throw new Error(`${path} returned an error (${response!.status()}).`);
      };
      if (profile.method === "FORM") {
        await go(profile.loginPath || "/login");
        await this.fillForm(page, profile, secret);
      } else if (profile.method === "STEPS") {
        await go(profile.loginPath || "/");
        const steps = stepsSchema.parse(profile.steps ?? []);
        const variables = { ...environmentVariables(env), ...secret };
        for (const step of steps)
          await runStep(page, step, {
            baseUrl: env.baseUrl,
            approved: site!.approved,
            variables,
          });
      } else {
        await go(profile.startPath || "/");
      }
      if (profile.method === "NONE") return { cookies: [], origins: [] };
      await this.confirm(page, profile);
      const state = await context.storageState({ indexedDB: true });
      await prisma.authProfile.updateMany({
        where: { id: profile.id, revision: profile.revision },
        data: {
          session: seal(JSON.stringify(state), scopes.session(profile.id)),
          sessionExpiresAt: new Date(
            Date.now() + profile.sessionMinutes * 60_000,
          ),
        },
      });
      return state;
    } finally {
      await this.browser.closeContext(context);
    }
  }

  // Playwright's own errors can repeat what was typed, so each has its own.
  private async fillForm(
    page: Page,
    profile: Profile,
    secret: Record<string, string>,
  ) {
    const username = locate(
      page,
      profile.usernameSelector ||
        'input[type="email"], input[autocomplete="username"], input[name*="user" i], input[name*="email" i], input[type="text"]',
      "label",
    );
    const password = locate(
      page,
      profile.passwordSelector || 'input[type="password"]',
      "label",
    );
    await username.fill(secret.username ?? "").catch(() => {
      throw new Error("The username field wasn’t found.");
    });
    // Some forms ask for the password on a second screen.
    if (!(await password.isVisible().catch(() => false)))
      await username.press("Enter").catch(() => undefined);
    await password.fill(secret.password ?? "").catch(() => {
      throw new Error("The password field wasn’t found.");
    });
    if (profile.submitSelector)
      await locate(page, profile.submitSelector)
        .click()
        .catch(() => {
          throw new Error("The sign-in button wasn’t found.");
        });
    else await password.press("Enter").catch(() => undefined);
  }

  private async confirm(page: Page, profile: Profile) {
    if (!profile.successPath && !profile.successSelector)
      throw new Error("Set a page or element that only appears after sign-in.");
    const deadline = Date.now() + 20_000;
    while (Date.now() < deadline) {
      const path = new URL(page.url()).pathname;
      const arrived =
        !profile.successPath || matchesPath(path, profile.successPath);
      if (
        arrived &&
        (!profile.successSelector ||
          (await locate(page, profile.successSelector)
            .isVisible()
            .catch(() => false)))
      )
        return;
      await page.waitForTimeout(250);
    }
    const path = new URL(page.url()).pathname;
    throw new Error(
      profile.method === "SESSION"
        ? `The saved session no longer works. Beacon ended up on ${path}. Import a new one.`
        : `Beacon signed in but ended up on ${path}, not the page or element you expect. Check the details.`,
    );
  }
}

/** Reads a scan's settings when it starts, so queued scans use current ones. */
export async function planScan(scanId: string, sessions: SessionKeeper) {
  const scan = await prisma.scanJob.findUniqueOrThrow({
    where: { id: scanId },
    select: {
      viewport: true,
      standard: true,
      environmentId: true,
      profileId: true,
      run: { select: { baseUrl: true } },
      route: {
        select: {
          url: true,
          project: {
            select: {
              host: true,
              disabledRules: true,
              excludeSelectors: true,
              scanStates: true,
            },
          },
        },
      },
    },
  });
  const { project } = scan.route;
  const env = scan.environmentId
    ? await prisma.environment.findUnique({ where: { id: scan.environmentId } })
    : null;
  if (scan.environmentId && !env)
    throw new BlockedError("The environment was removed.");
  const profile = scan.profileId
    ? await prisma.authProfile.findUnique({
        where: { id: scan.profileId },
        select: { loginPath: true },
      })
    : null;
  const page = new URL(scan.route.url);
  const base = scan.run?.baseUrl ?? env?.baseUrl;
  const url = base
    ? new URL(page.pathname + page.search + page.hash, base).href
    : page.href;
  const storageState = scan.profileId
    ? await sessions.session(scan.profileId)
    : undefined;
  const options: ScanOptions = {
    ...viewportOptions(scan.viewport),
    ...siteOptions(env, {
      host: project?.host,
      baseUrl: scan.run?.baseUrl,
      loginPath: profile?.loginPath,
      signedIn: !!storageState,
    }),
    tags: standardTags(scan.standard),
    disableRules: project?.disabledRules,
    excludeSelectors: project?.excludeSelectors,
    scanStates: project?.scanStates,
    storageState,
  };
  return { url, options, profileId: storageState ? scan.profileId : null };
}
