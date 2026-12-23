"use server";

import { randomUUID } from "node:crypto";
import { z } from "zod";
import { hostAllowed, stepsSchema } from "@beacon/core";
import { open, scopes, seal, vaultReady } from "@beacon/core/build/vault";
import { prisma, Prisma } from "@beacon/db";
import { lines, optionalNumber, pairs } from "@/lib/form";
import { registerRouteSchema } from "@/lib/zod-schemas";
import { allowed, audit, denied, findWebsite, refreshed, unavailable, type Workspace } from "@/lib/workspace";

const noVault = { error: "Beacon can’t store credentials yet. Set BEACON_VAULT_KEY on this server." };
const domain = /^(\*\.)?([a-z\d]([a-z\d-]*[a-z\d])?)(\.[a-z\d]([a-z\d-]*[a-z\d])?)*(:\d+)?$/i;
// Set by the browser itself. Changing them breaks the page or hides who asked.
const reserved = /^(host|cookie|content-length|transfer-encoding|connection|user-agent)$/i;

const details = z.object({
  name: z.string().trim().min(1, "Enter a name.").max(60, "Use at most 60 characters for the name."),
  kind: z.enum(["PRODUCTION", "STAGING", "DEVELOPMENT"]),
  baseUrl: registerRouteSchema.shape.url,
});

export async function saveEnvironment(projectId: string, id: string | null, form: FormData) {
  const workspace = await allowed("secrets");
  if (!workspace) return denied;
  const website = await findWebsite(workspace, projectId);
  if (!website) return unavailable;
  const existing = id ? await prisma.environment.findFirst({ where: { id, projectId } }) : null;
  if (id && !existing) return unavailable;
  const parsed = details.safeParse({ name: form.get("name"), kind: form.get("kind"), baseUrl: form.get("baseUrl") });
  if (!parsed.success) return { error: parsed.error.issues[0]!.message };
  const base = new URL(parsed.data.baseUrl);
  const approvedDomains = [...new Set([base.host, ...lines(form.get("approvedDomains"), /[\s,]+/).map((d) => d.toLowerCase())])];
  const wrong = approvedDomains.find((entry) => !domain.test(entry));
  if (wrong) return { error: `“${wrong}” isn’t a domain. Use names like login.example.com or *.example.com.` };
  if (approvedDomains.some((entry) => /^\*\.[a-z]+$/i.test(entry))) return { error: "A wildcard needs a full domain, like *.example.com." };
  const key = existing?.id ?? randomUUID();
  // Saved values are never sent back to the browser. An empty box keeps them.
  const secrets: { headers?: string | null; variables?: string | null } = {};
  for (const [field, separator, scope] of [
    ["headers", ":", scopes.headers(key)],
    ["variables", "=", scopes.variables(key)],
  ] as const) {
    if (form.has("clear-" + field)) secrets[field] = null;
    else if (String(form.get(field) ?? "").trim()) {
      const values = pairs(form.get(field), separator);
      if (!values)
        return { error: field === "headers" ? "Write each header as Name: value." : "Write each variable as NAME=value." };
      const names = Object.keys(values);
      if (field === "headers" && names.some((name) => reserved.test(name) || !/^[\w-]+$/.test(name)))
        return { error: "One of the headers can’t be set. Remove Host, Cookie or User-Agent." };
      if (field === "variables" && names.some((name) => !/^[\w.-]+$/.test(name)))
        return { error: "Use letters, numbers and underscores in variable names." };
      if (!vaultReady()) return noVault;
      secrets[field] = seal(JSON.stringify(values), scope);
    }
  }
  const data = {
    name: parsed.data.name, kind: parsed.data.kind, baseUrl: base.origin,
    approvedDomains, maskSelectors: lines(form.get("maskSelectors")), ...secrets,
  };
  await prisma.$transaction(async (tx) => {
    if (existing) {
      await tx.environment.update({ where: { id: key }, data });
      // Signed-in state for another address is no longer safe to reuse.
      if (existing.baseUrl !== data.baseUrl)
        await tx.authProfile.updateMany({
          where: { environmentId: key },
          data: { session: null, sessionExpiresAt: null, status: "UNVERIFIED", revision: { increment: 1 } },
        });
    } else await tx.environment.create({ data: { id: key, projectId, ...data } });
    await audit(workspace, existing ? "Changed environment" : "Added environment", `${data.name} on ${website.host}`, projectId, tx);
  });
  return refreshed();
}

const findEnvironment = (workspace: Workspace, id: string) =>
  prisma.environment.findFirst({ where: { id, project: workspace.projectWhere } });

export async function deleteEnvironment(id: string) {
  const workspace = await allowed("secrets");
  if (!workspace) return denied;
  const environment = await findEnvironment(workspace, id);
  if (!environment) return unavailable;
  await prisma.environment.delete({ where: { id } });
  await audit(workspace, "Deleted environment", environment.name, environment.projectId);
  return refreshed();
}

const text = z.string().trim().max(500).transform((value) => value || null);
const place = text.refine((value) => !value || value.startsWith("/"), "Start paths with a slash, like /login.");
const profile = z.object({
  name: z.string().trim().min(1, "Enter a name, like Customer.").max(60, "Use at most 60 characters for the name."),
  method: z.enum(["NONE", "FORM", "STEPS", "SESSION"]),
  loginPath: place, usernameSelector: text, passwordSelector: text, submitSelector: text,
  successPath: place, successSelector: text, startPath: place,
});

export async function saveProfile(environmentId: string, id: string | null, form: FormData) {
  const workspace = await allowed("secrets");
  if (!workspace) return denied;
  const environment = await findEnvironment(workspace, environmentId);
  const existing = id ? await prisma.authProfile.findFirst({ where: { id, environmentId } }) : null;
  if (!environment || (id && !existing)) return unavailable;
  const get = (key: string) => String(form.get(key) ?? "");
  const parsed = profile.safeParse(
    Object.fromEntries(Object.keys(profile.shape).map((key) => [key, get(key)])),
  );
  if (!parsed.success) return { error: parsed.error.issues[0]!.message };
  const data = parsed.data;
  const guest = data.method === "NONE";
  if (!guest && !data.successPath && !data.successSelector)
    return { error: "Say how Beacon can tell that sign-in worked: a path, an element, or both." };
  if ((data.method === "FORM" || data.method === "STEPS") && !data.loginPath) return { error: "Enter the sign-in path." };
  let steps: Prisma.InputJsonValue | undefined;
  if (data.method === "STEPS") {
    let raw: unknown;
    try {
      raw = JSON.parse(get("steps"));
    } catch {
      raw = null;
    }
    const list = stepsSchema.safeParse(raw);
    if (!list.success || !list.data.length) return { error: list.error?.issues[0]?.message ?? "Add the steps that sign in." };
    steps = list.data;
  }
  const sessionMinutes = optionalNumber(get("sessionMinutes"), 5, 1440);
  if (sessionMinutes instanceof Error) return { error: "Keep sessions for 5 to 1,440 minutes." };

  const key = existing?.id ?? randomUUID();
  const username = get("username");
  const password = get("password");
  const session = get("session").trim();
  let secret: string | null | undefined = existing && existing.method === data.method ? undefined : null;
  if (data.method === "SESSION") {
    if (session) {
      const checked = readSession(session, environment.approvedDomains);
      if ("error" in checked) return { error: checked.error! };
      if (!vaultReady()) return noVault;
      secret = seal(JSON.stringify({ state: checked.state }), scopes.credentials(key));
    } else if (secret === null) return { error: "Paste the saved session." };
  } else if (!guest && (username || password)) {
    if (!vaultReady()) return noVault;
    let saved: { username?: string; password?: string } = {};
    if (existing?.secret && secret === undefined) saved = JSON.parse(open(existing.secret, scopes.credentials(key)));
    secret = seal(
      JSON.stringify({ username: username || saved.username || "", password: password || saved.password || "" }),
      scopes.credentials(key),
    );
  }
  if (data.method === "FORM" && secret === null && !(username && password)) return { error: "Enter the test account’s username and password." };

  const row = {
    ...data,
    ...(steps === undefined ? { steps: Prisma.DbNull } : { steps }),
    ...(secret === undefined ? {} : { secret }),
    sessionMinutes: sessionMinutes ?? 60,
    // Nothing is trusted until Beacon signs in with it.
    session: null, sessionExpiresAt: null, error: null,
    status: guest ? ("VERIFIED" as const) : ("UNVERIFIED" as const),
    checkPending: !guest,
  };
  await prisma.$transaction(async (tx) => {
    if (existing) await tx.authProfile.update({ where: { id: key }, data: { ...row, revision: { increment: 1 } } });
    else await tx.authProfile.create({ data: { id: key, environmentId, ...row } });
    await audit(workspace, existing ? "Changed test profile" : "Added test profile", `${data.name} in ${environment.name}`, environment.projectId, tx);
  });
  return refreshed();
}

const storageState = z.object({
  cookies: z.array(z.object({ name: z.string(), value: z.string(), domain: z.string(), path: z.string() }).loose()).default([]),
  origins: z
    .array(z.object({ origin: z.url(), localStorage: z.array(z.object({ name: z.string(), value: z.string() })) }).loose())
    .default([]),
});
/** Keeps only what belongs to the approved domains. */
function readSession(value: string, approved: string[]) {
  if (value.length > 500_000) return { error: "This session file is too large." };
  let parsed;
  try {
    parsed = storageState.safeParse(JSON.parse(value));
  } catch {
    return { error: "This isn’t valid JSON. Paste the file saved by Playwright’s storageState." };
  }
  if (!parsed.success) return { error: "This isn’t a saved session. Paste the file saved by Playwright’s storageState." };
  const names = approved.map((entry) => entry.replace(/:\d+$/, ""));
  const cookies = parsed.data.cookies.filter(({ domain: host }) => {
    const name = host.replace(/^\./, "").toLowerCase();
    return hostAllowed(name, names) || names.some((entry) => entry.replace(/^\*\./, "").endsWith("." + name) || entry === name);
  });
  const origins = parsed.data.origins.filter(({ origin }) => hostAllowed(new URL(origin).host, approved));
  if (!cookies.length && !origins.length) return { error: "Nothing in this session belongs to the environment’s approved domains." };
  return { state: { cookies, origins } };
}

const findProfile = (workspace: Workspace, id: string) =>
  prisma.authProfile.findFirst({
    where: { id, environment: { project: workspace.projectWhere } },
    include: { environment: { select: { projectId: true, name: true } } },
  });

/** Signs in again from the start and checks that it worked. */
export async function checkProfile(id: string) {
  const workspace = await allowed("scan");
  if (!workspace) return denied;
  const found = await findProfile(workspace, id);
  if (!found || found.method === "NONE" || found.status === "REVOKED") return unavailable;
  await prisma.authProfile.update({
    where: { id },
    data: { checkPending: true, session: null, sessionExpiresAt: null, error: null, status: "UNVERIFIED" },
  });
  return refreshed();
}

/** Removes the credentials now. The profile stays, so pages that use it stop
 * with a clear reason instead of being scanned signed out. */
export async function revokeProfile(id: string) {
  const workspace = await allowed("secrets");
  if (!workspace) return denied;
  const found = await findProfile(workspace, id);
  if (!found) return unavailable;
  await prisma.authProfile.update({
    where: { id },
    data: {
      secret: null, session: null, sessionExpiresAt: null, status: "REVOKED", checkPending: false,
      error: null, revision: { increment: 1 },
    },
  });
  await audit(workspace, "Revoked test profile", `${found.name} in ${found.environment.name}`, found.environment.projectId);
  return refreshed();
}

export async function deleteProfile(id: string) {
  const workspace = await allowed("secrets");
  if (!workspace) return denied;
  const found = await findProfile(workspace, id);
  if (!found) return unavailable;
  const pages = await prisma.route.count({ where: { profileId: id } });
  if (pages)
    return { error: `${pages} ${pages === 1 ? "page uses" : "pages use"} this profile. Choose another profile for them first.` };
  await prisma.authProfile.delete({ where: { id } });
  await audit(workspace, "Deleted test profile", `${found.name} in ${found.environment.name}`, found.environment.projectId);
  return refreshed();
}
