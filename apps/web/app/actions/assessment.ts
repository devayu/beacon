"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { isStandard, manualChecks } from "@beacon/core";
import { CheckResult, prisma } from "@beacon/db";
import { fileKind } from "@/lib/evidence";
import { allowed, audit, denied, findWebsite, refreshed, unavailable, type Workspace } from "@/lib/workspace";

const details = z.object({
  title: z.string().trim().min(1, "Enter a title.").max(120, "Use at most 120 characters for the title."),
  scope: z.string().trim().min(1, "Say which pages or flows this covers.").max(2000),
  setup: z.string().trim().max(500),
});
const signedOff = { error: "This assessment is signed off. Reopen it to make changes." };

const find = (workspace: Workspace, id: string) =>
  prisma.assessment.findFirst({ where: { id, project: workspace.projectWhere } });

export async function createAssessment(projectId: string, form: FormData) {
  const workspace = await allowed("assess");
  if (!workspace) return denied;
  const website = await findWebsite(workspace, projectId);
  if (!website) return unavailable;
  const parsed = details.safeParse({ title: form.get("title"), scope: form.get("scope"), setup: form.get("setup") ?? "" });
  if (!parsed.success) return { error: parsed.error.issues[0]!.message };
  const standard = form.get("standard");
  if (!isStandard(standard)) return { error: "Choose a standard." };
  const { id } = await prisma.assessment.create({
    data: { projectId, ...parsed.data, standard, auditor: workspace.user.name || workspace.user.email },
  });
  await audit(workspace, "Started assessment", `${parsed.data.title} on ${website.host}`, projectId);
  refreshed();
  redirect(`/websites/${projectId}/assessments/${id}`);
}

export async function updateAssessment(id: string, form: FormData) {
  const workspace = await allowed("assess");
  if (!workspace) return denied;
  const assessment = await find(workspace, id);
  if (!assessment) return unavailable;
  if (assessment.signedOffAt) return signedOff;
  const parsed = details.extend({ summary: z.string().trim().max(5000) }).safeParse({
    title: form.get("title"), scope: form.get("scope"), setup: form.get("setup") ?? "", summary: form.get("summary") ?? "",
  });
  if (!parsed.success) return { error: parsed.error.issues[0]!.message };
  await prisma.assessment.update({ where: { id }, data: parsed.data });
  return refreshed();
}

export async function saveResult(id: string, key: string, input: { result?: string | null; notes?: string }) {
  const workspace = await allowed("assess");
  if (!workspace) return denied;
  const assessment = await find(workspace, id);
  if (!assessment || !isStandard(assessment.standard)) return unavailable;
  if (assessment.signedOffAt) return signedOff;
  if (!manualChecks(assessment.standard).some((check) => check.key === key)) return unavailable;
  const result = input.result === undefined ? undefined : input.result && Object.hasOwn(CheckResult, input.result) ? (input.result as CheckResult) : null;
  const notes = input.notes === undefined ? undefined : String(input.notes).trim().slice(0, 5000);
  const data = { result, notes, updatedBy: workspace.user.name || workspace.user.email };
  await prisma.assessmentResult.upsert({
    where: { assessmentId_key: { assessmentId: id, key } },
    create: { assessmentId: id, key, ...data },
    update: data,
  });
  return refreshed();
}

const maxFiles = 6;
export async function addEvidence(id: string, key: string, form: FormData) {
  const workspace = await allowed("assess");
  if (!workspace) return denied;
  const assessment = await find(workspace, id);
  if (!assessment || !isStandard(assessment.standard) || !manualChecks(assessment.standard).some((check) => check.key === key))
    return unavailable;
  if (assessment.signedOffAt) return signedOff;
  const file = form.get("file");
  if (!(file instanceof File) || !file.size) return { error: "Choose a file." };
  if (file.size > 3_000_000) return { error: "Use a file under 3 MB." };
  const data = Buffer.from(await file.arrayBuffer());
  const type = fileKind(data);
  if (!type) return { error: "Use a PNG, JPEG, WebP, PDF or plain text file." };
  return prisma.$transaction(async (tx) => {
    const updatedBy = workspace.user.name || workspace.user.email;
    const result = await tx.assessmentResult.upsert({
      where: { assessmentId_key: { assessmentId: id, key } },
      create: { assessmentId: id, key, updatedBy },
      update: { updatedBy },
      include: { _count: { select: { attachments: true } } },
    });
    if (result._count.attachments >= maxFiles) return { error: `Add up to ${maxFiles} files to a check.` };
    await tx.attachment.create({
      data: { organizationId: workspace.organization.id, resultId: result.id, name: file.name.slice(0, 120), type, data },
    });
    return refreshed();
  });
}

export async function removeEvidence(attachmentId: string) {
  const workspace = await allowed("assess");
  if (!workspace) return denied;
  const attachment = await prisma.attachment.findFirst({
    where: { id: attachmentId, result: { assessment: { project: workspace.projectWhere } } },
    select: { id: true, result: { select: { assessment: { select: { signedOffAt: true } } } } },
  });
  if (!attachment) return unavailable;
  if (attachment.result?.assessment.signedOffAt) return signedOff;
  await prisma.attachment.delete({ where: { id: attachmentId } });
  return refreshed();
}

/** Every check needs an answer before someone puts their name to it. */
export async function setSignedOff(id: string, signed: boolean) {
  const workspace = await allowed("assess");
  if (!workspace) return denied;
  const assessment = await find(workspace, id);
  if (!assessment || !isStandard(assessment.standard)) return unavailable;
  const name = workspace.user.name || workspace.user.email;
  if (signed) {
    const checks = manualChecks(assessment.standard);
    const done = await prisma.assessmentResult.count({
      where: { assessmentId: id, result: { not: null }, key: { in: checks.map((check) => check.key) } },
    });
    if (done < checks.length) return { error: `${checks.length - done} checks still need a result.` };
  }
  await prisma.assessment.update({
    where: { id },
    data: signed ? { signedOffBy: name, signedOffAt: new Date() } : { signedOffBy: null, signedOffAt: null },
  });
  await audit(workspace, signed ? "Signed off assessment" : "Reopened assessment", assessment.title, assessment.projectId);
  return refreshed();
}

export async function deleteAssessment(id: string) {
  const workspace = await allowed("admin");
  if (!workspace) return denied;
  const assessment = await find(workspace, id);
  if (!assessment) return unavailable;
  await prisma.assessment.delete({ where: { id } });
  await audit(workspace, "Deleted assessment", assessment.title, assessment.projectId);
  refreshed();
  redirect(`/websites/${assessment.projectId}/assessments`);
}
