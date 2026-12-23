"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { roles } from "@beacon/core";
import { hashToken, newToken } from "@beacon/core/build/vault";
import { appUrl, emailDeliveries, prisma } from "@beacon/db";
import { auth } from "@/lib/auth";
import { checkUnauthorizedAccess } from "@/lib/get-session";
import { billingReady } from "@/lib/billing";
import { cookieOptions } from "@/lib/cookie";
import {
  allowed, audit, denied, getWorkspace, refreshed, unavailable, workspaceCookie,
} from "@/lib/workspace";

const nameSchema = z.string().trim().min(1, "Enter a name.").max(60, "Use at most 60 characters.");

export async function switchWorkspace(id: string) {
  const user = await checkUnauthorizedAccess();
  const member = await prisma.member.findFirst({
    where: { userId: user.id, organizationId: String(id) },
    select: { id: true },
  });
  if (!member) return unavailable;
  (await cookies()).set(workspaceCookie, id, cookieOptions);
  refreshed();
  redirect("/overview");
}

export async function createWorkspace(form: FormData) {
  const user = await checkUnauthorizedAccess();
  const name = nameSchema.safeParse(form.get("name"));
  if (!name.success) return { error: name.error.issues[0]!.message };
  const made = await prisma.$transaction(async (tx) => {
    // Two quick clicks wait for each other, so both can't pass the checks.
    await tx.$queryRaw`SELECT id FROM "user" WHERE id = ${user.id} FOR UPDATE`;
    const owned = await tx.member.findMany({
      where: { userId: user.id, role: "OWNER" },
      orderBy: { createdAt: "asc" },
      select: { organization: { select: { name: true, plan: true } } },
    });
    if (owned.length >= 25) return { error: "You can own up to 25 workspaces." };
    const free = billingReady && owned.find(({ organization }) => organization.plan === "FREE");
    if (free)
      return { error: `You can have one free workspace, and “${free.organization.name}” is yours. Upgrade it in Billing, then add another.` };
    return tx.organization.create({
      data: { name: name.data, members: { create: { userId: user.id, role: "OWNER" } } },
      select: { id: true },
    });
  });
  if ("error" in made) return made;
  const { id } = made;
  (await cookies()).set(workspaceCookie, id, cookieOptions);
  refreshed();
  redirect("/overview");
}

const settings = z.object({
  name: nameSchema,
  retentionDays: z.preprocess(
    (value) => (value === "forever" ? null : Number(value)),
    z.union([z.null(), z.literal([30, 90, 180, 365, 730])], "Choose how long to keep scans."),
  ),
});
export async function updateWorkspace(form: FormData) {
  const workspace = await allowed("admin");
  if (!workspace) return denied;
  const parsed = settings.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0]!.message };
  await prisma.organization.update({ where: { id: workspace.organization.id }, data: parsed.data });
  await audit(workspace, "Changed workspace settings", parsed.data.name);
  return refreshed();
}

const branding = z.object({
  brandName: z.string().trim().max(80).transform((value) => value || null),
  brandWebsite: z.union([z.literal("").transform(() => null), z.url({ protocol: /^https?$/, error: "Enter a full website address, like https://example.com." })]),
  brandColor: z.union([z.literal("").transform(() => null), z.string().regex(/^#[\da-f]{6}$/i, "Enter a colour like #1f6feb.")]),
});
const logoTypes: Record<string, (bytes: Buffer) => boolean> = {
  "image/png": (b) => b.subarray(1, 4).toString() === "PNG",
  "image/jpeg": (b) => b[0] === 0xff && b[1] === 0xd8,
  "image/webp": (b) => b.subarray(8, 12).toString() === "WEBP",
};
export async function updateBranding(form: FormData) {
  const workspace = await allowed("admin");
  if (!workspace) return denied;
  if (!workspace.limits.whiteLabel) return { error: "Custom branding needs the Team plan." };
  const parsed = branding.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0]!.message };
  const organizationId = workspace.organization.id;
  const logo = form.get("logo");
  let brandLogoId: string | null | undefined = form.has("removeLogo") ? null : undefined;
  let file: { name: string; type: string; data: Buffer<ArrayBuffer> } | undefined;
  if (logo instanceof File && logo.size) {
    if (logo.size > 300_000) return { error: "Use a logo under 300 KB." };
    const data = Buffer.from(await logo.arrayBuffer());
    if (!logoTypes[logo.type]?.(data)) return { error: "Use a PNG, JPEG or WebP logo." };
    file = { name: logo.name.slice(0, 120), type: logo.type, data };
  }
  await prisma.$transaction(async (tx) => {
    // Older reports keep the logo they were made with, so the file stays.
    if (file) brandLogoId = (await tx.attachment.create({ data: { ...file, organizationId } })).id;
    await tx.organization.update({ where: { id: organizationId }, data: { ...parsed.data, brandLogoId } });
    await audit(workspace, "Changed report branding", parsed.data.brandName ?? workspace.organization.name, null, tx);
  });
  return refreshed();
}

export async function deleteWorkspace(form: FormData) {
  const workspace = await allowed("billing");
  if (!workspace) return denied;
  const { organization, all } = workspace;
  if (form.get("confirmation") !== organization.name) return { error: "Type the workspace name exactly as shown." };
  if (all.length < 2) return { error: "This is your only workspace. Create another one first." };
  if (organization.paddleSubscriptionId) return { error: "Cancel the subscription in Billing first." };
  if (await prisma.project.count({ where: { organizationId: organization.id } }))
    return { error: "Delete its websites first, so nothing is lost by accident." };
  await prisma.organization.delete({ where: { id: organization.id } });
  (await cookies()).delete(workspaceCookie);
  refreshed();
  redirect("/overview");
}

export async function updateAccount(form: FormData) {
  const name = nameSchema.safeParse(form.get("name"));
  if (!name.success) return { error: name.error.issues[0]!.message };
  await auth.api.updateUser({ headers: await headers(), body: { name: name.data } });
  return refreshed();
}

/* ---------- team ---------- */

const invite = z.object({
  email: z.email("Enter a valid email address.").transform((value) => value.toLowerCase()),
  role: z.enum(roles).exclude(["OWNER"]),
  projectIds: z.array(z.string()),
});
const inviteDays = 7;

export async function inviteMember(form: FormData): Promise<{ error: string } | { error: null; link: string; emailed: boolean }> {
  const workspace = await allowed("admin");
  if (!workspace) return denied;
  const parsed = invite.safeParse({
    email: form.get("email"),
    role: form.get("role"),
    projectIds: form.get("access") === "some" ? form.getAll("projects") : [],
  });
  if (!parsed.success) return { error: parsed.error.issues[0]!.message };
  const { email, role } = parsed.data;
  if (form.get("access") === "some" && !parsed.data.projectIds.length)
    return { error: "Choose at least one website, or give access to all of them." };
  const organizationId = workspace.organization.id;
  const { limits } = workspace;
  if (limits.members !== null) {
    const used =
      (await prisma.member.count({ where: { organizationId } })) +
      (await prisma.invitation.count({ where: { organizationId, email: { not: email }, expiresAt: { gt: new Date() } } }));
    if (used >= limits.members)
      return { error: `The ${limits.name} plan includes ${limits.members} ${limits.members === 1 ? "person" : "people"}. Upgrade in Billing to add more.` };
  }
  if (await prisma.member.findFirst({ where: { organizationId, user: { email } }, select: { id: true } }))
    return { error: "This person is already in the workspace." };
  const projects = await prisma.project.findMany({
    where: { AND: [workspace.projectWhere, { id: { in: parsed.data.projectIds } }] },
    select: { id: true },
  });
  const { token, hash } = newToken("inv_");
  const link = `${appUrl()}/join/${token}`;
  const data = {
    role,
    projectIds: projects.map((project) => project.id),
    tokenHash: hash,
    invitedBy: workspace.user.name || workspace.user.email,
    expiresAt: new Date(Date.now() + inviteDays * 86_400_000),
  };
  const emailed = !!(process.env.RESEND_API_KEY && process.env.BEACON_EMAIL_FROM);
  await prisma.$transaction(async (tx) => {
    await tx.invitation.upsert({
      where: { organizationId_email: { organizationId, email } },
      create: { organizationId, email, ...data },
      update: { ...data, createdAt: new Date() },
    });
    if (emailed)
      await tx.delivery.createMany({
        data: emailDeliveries(organizationId, [email], {
          title: `${data.invitedBy} invited you to ${workspace.organization.name} on Beacon`,
          lines: [{ text: `The invitation works for ${inviteDays} days, for ${email}.` }],
          action: { label: "Join the workspace", url: link },
        }),
      });
    await audit(workspace, "Invited", `${email} as ${role.toLowerCase()}`, null, tx);
  });
  refreshed();
  return { error: null, link, emailed };
}

export async function revokeInvitation(id: string) {
  const workspace = await allowed("admin");
  if (!workspace) return denied;
  const found = await prisma.invitation.findFirst({ where: { id, organizationId: workspace.organization.id } });
  if (!found) return unavailable;
  await prisma.invitation.delete({ where: { id } });
  await audit(workspace, "Withdrew invitation", found.email);
  return refreshed();
}

export async function updateMember(id: string, form: FormData) {
  const workspace = await allowed("admin");
  if (!workspace) return denied;
  const role = z.enum(roles).safeParse(form.get("role"));
  if (!role.success) return { error: "Choose a role." };
  const some = form.get("access") === "some" && role.data !== "OWNER";
  const projects = await prisma.project.findMany({
    where: { AND: [workspace.projectWhere, { id: { in: form.getAll("projects").map(String) } }] },
    select: { id: true },
  });
  if (some && !projects.length) return { error: "Choose at least one website, or give access to all of them." };
  const organizationId = workspace.organization.id;
  return prisma.$transaction(async (tx) => {
    // Two owners demoting each other at once must not leave nobody.
    await tx.$queryRaw`SELECT id FROM organization WHERE id = ${organizationId} FOR UPDATE`;
    const member = await tx.member.findFirst({ where: { id, organizationId }, include: { user: { select: { name: true, email: true } } } });
    if (!member) return unavailable;
    if ((member.role === "OWNER" || role.data === "OWNER") && workspace.role !== "OWNER")
      return { error: "Only an owner can change owners." };
    if (member.role === "OWNER" && role.data !== "OWNER" && (await tx.member.count({ where: { organizationId, role: "OWNER" } })) < 2)
      return { error: "A workspace needs an owner. Make someone else an owner first." };
    await tx.member.update({ where: { id }, data: { role: role.data, projectIds: some ? projects.map((p) => p.id) : [] } });
    await audit(workspace, "Changed access", `${member.user.name || member.user.email} to ${role.data.toLowerCase()}`, null, tx);
    return refreshed();
  });
}

/** Removes someone, or lets a person leave. */
export async function removeMember(id: string) {
  const workspace = await getWorkspace();
  const organizationId = workspace.organization.id;
  const result = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM organization WHERE id = ${organizationId} FOR UPDATE`;
    const member = await tx.member.findFirst({ where: { id, organizationId }, include: { user: { select: { id: true, name: true, email: true } } } });
    if (!member) return unavailable;
    const self = member.user.id === workspace.user.id;
    if (!self && !workspace.can("admin")) return denied;
    if (member.role === "OWNER") {
      if (!self && workspace.role !== "OWNER") return { error: "Only an owner can remove owners." };
      if ((await tx.member.count({ where: { organizationId, role: "OWNER" } })) < 2)
        return { error: "A workspace needs an owner. Make someone else an owner first." };
    }
    await tx.member.delete({ where: { id } });
    // Their open work goes back to the pile instead of to nobody.
    await tx.issue.updateMany({
      where: { assigneeId: member.user.id, project: { organizationId } },
      data: { assigneeId: null },
    });
    await audit(workspace, self ? "Left the workspace" : "Removed", member.user.name || member.user.email, null, tx);
    return { error: null, self };
  });
  if (result.error) return { error: result.error };
  if ("self" in result && result.self) {
    (await cookies()).delete(workspaceCookie);
    refreshed();
    redirect("/overview");
  }
  return refreshed();
}

export async function acceptInvitation(token: string) {
  const user = await checkUnauthorizedAccess();
  const joined = await prisma.$transaction(async (tx) => {
    const invitation = await tx.invitation.findUnique({ where: { tokenHash: hashToken(String(token)) } });
    if (!invitation || invitation.expiresAt < new Date()) return { error: "This invitation expired or was withdrawn. Ask for a new one." };
    if (invitation.email !== user.email.toLowerCase())
      return { error: `This invitation is for ${invitation.email}. Sign in with that address.` };
    const { organizationId, role, projectIds } = invitation;
    await tx.member.upsert({
      where: { organizationId_userId: { organizationId, userId: user.id } },
      create: { organizationId, userId: user.id, role, projectIds },
      update: {},
    });
    await tx.invitation.delete({ where: { id: invitation.id } });
    await tx.auditEvent.create({
      data: { organizationId, actor: user.name || user.email, action: "Joined the workspace", target: user.email },
    });
    return { error: null, organizationId };
  });
  if (joined.error !== null) return { error: joined.error };
  (await cookies()).set(workspaceCookie, joined.organizationId!, cookieOptions);
  refreshed();
  redirect("/overview");
}
