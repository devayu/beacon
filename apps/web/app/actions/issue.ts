"use server";

import { issueStatuses, needsReason, openStatuses, statusNames, type IssueStatus } from "@beacon/core";
import { prisma, PriorityLevel, type Prisma } from "@beacon/db";
import { lines } from "@/lib/form";
import { priorityNames } from "@/lib/priority";
import { allowed, audit, denied, refreshed, unavailable, type Workspace } from "@/lib/workspace";

const who = (workspace: Workspace) => workspace.user.name || workspace.user.email;

type Change = {
  status?: IssueStatus;
  reason?: string;
  assigneeId?: string | null;
  priority?: PriorityLevel;
  dueAt?: string | null;
  labels?: string[];
  addLabel?: string;
};

/** Applies one change to any number of issues and records who made it. */
export async function updateIssues(ids: string[], change: Change): Promise<{ error: string | null }> {
  const workspace = await allowed("triage");
  if (!workspace) return denied;
  if (!Array.isArray(ids) || !ids.length || ids.length > 500 || typeof change !== "object") return unavailable;
  const { status, assigneeId, priority, dueAt } = change;
  if (status && !issueStatuses.includes(status)) return unavailable;
  if (priority && !Object.hasOwn(priorityNames, priority)) return unavailable;
  const reason = String(change.reason ?? "").trim().slice(0, 1000);
  if (status && needsReason(status) && reason.length < 3)
    return { error: "Say why. The reason stays on the issue and in reports." };
  const due = dueAt ? new Date(dueAt + "T00:00:00Z") : null;
  if (due && Number.isNaN(due.getTime())) return { error: "Choose a valid date." };
  let assignee: { id: string; name: string; projectIds: string[]; role: string } | null = null;
  if (assigneeId) {
    const member = await prisma.member.findFirst({
      where: { organizationId: workspace.organization.id, userId: String(assigneeId) },
      select: { role: true, projectIds: true, user: { select: { id: true, name: true, email: true } } },
    });
    if (!member) return { error: "This person is no longer in the workspace." };
    assignee = { id: member.user.id, name: member.user.name || member.user.email, projectIds: member.projectIds, role: member.role };
  }
  const labels = change.labels && lines(change.labels.join("\n")).slice(0, 10);
  const addLabel = String(change.addLabel ?? "").trim();
  if ([...(labels ?? []), addLabel].some((label) => label.length > 40)) return { error: "Use at most 40 characters for a label." };

  return prisma.$transaction(async (tx) => {
    const issues = await tx.issue.findMany({
      where: { id: { in: ids.map(String) }, project: workspace.projectWhere },
      include: { project: { select: { organizationId: true } }, tickets: { where: { externalId: { not: null } } } },
    });
    if (!issues.length) return unavailable;
    if (assignee && assignee.role !== "OWNER" && assignee.projectIds.length && issues.some((issue) => !assignee.projectIds.includes(issue.projectId)))
      return { error: `${assignee.name} doesn’t have access to this website.` };
    const now = new Date();
    const events: Prisma.IssueEventCreateManyInput[] = [];
    const deliveries: Prisma.DeliveryCreateManyInput[] = [];
    for (const issue of issues) {
      const note = (kind: string, body: string) => events.push({ issueId: issue.id, kind, body, actor: who(workspace) });
      const data: Prisma.IssueUncheckedUpdateInput = {};
      if (status && (status !== issue.status || (needsReason(status) && reason !== issue.reason))) {
        data.status = status;
        data.reason = needsReason(status) ? reason : null;
        data.resolvedAt = status === "RESOLVED" ? now : null;
        note("status", `Changed from ${statusNames[issue.status]} to ${statusNames[status]}${reason ? `. ${reason}` : ""}`);
        const isOpen = openStatuses.includes(status);
        for (const ticket of issue.tickets)
          if (ticket.closed === isOpen)
            deliveries.push({
              organizationId: workspace.organization.id, kind: "ticket-state", target: ticket.id,
              payload: { state: isOpen ? "open" : "closed" },
            });
      }
      if (assigneeId !== undefined && (assignee?.id ?? null) !== issue.assigneeId) {
        data.assigneeId = assignee?.id ?? null;
        note("assign", assignee ? `Assigned to ${assignee.name}` : "Removed the assignee");
      }
      if (priority && priority !== issue.priority) {
        data.priority = priority;
        note("priority", `Changed priority to ${priorityNames[priority]}`);
      }
      if (dueAt !== undefined && due?.getTime() !== issue.dueAt?.getTime()) {
        data.dueAt = due;
        note("due", due ? `Set the due date to ${due.toISOString().slice(0, 10)}` : "Removed the due date");
      }
      const nextLabels = labels ?? (addLabel ? [...new Set([...issue.labels, addLabel])].slice(0, 10) : null);
      if (nextLabels && nextLabels.join("\n") !== issue.labels.join("\n")) {
        data.labels = nextLabels;
        note("labels", nextLabels.length ? `Set labels to ${nextLabels.join(", ")}` : "Removed all labels");
      }
      if (Object.keys(data).length) await tx.issue.update({ where: { id: issue.id }, data });
    }
    if (events.length) await tx.issueEvent.createMany({ data: events });
    if (deliveries.length) await tx.delivery.createMany({ data: deliveries });
    if (status && needsReason(status))
      await audit(workspace, `Marked as ${statusNames[status].toLowerCase()}`, `${issues.length === 1 ? issues[0]!.help : `${issues.length} issues`}: ${reason}`, issues.length === 1 ? issues[0]!.projectId : null, tx);
    return refreshed();
  }, { timeout: 30_000 });
}

export async function commentOnIssue(id: string, form: FormData) {
  const workspace = await allowed("triage");
  if (!workspace) return denied;
  const body = String(form.get("body") ?? "").trim();
  if (!body) return { error: "Write a comment first." };
  if (body.length > 5000) return { error: "Use at most 5,000 characters." };
  const issue = await prisma.issue.findFirst({ where: { id, project: workspace.projectWhere }, select: { id: true } });
  if (!issue) return unavailable;
  await prisma.issueEvent.create({ data: { issueId: id, kind: "comment", actor: who(workspace), body } });
  return refreshed();
}

/** The scanner creates the ticket and fills in its link. */
export async function createTicket(id: string, integrationId: string) {
  const workspace = await allowed("triage");
  if (!workspace) return denied;
  const issue = await prisma.issue.findFirst({ where: { id, project: workspace.projectWhere }, select: { id: true, projectId: true } });
  const integration = await prisma.integration.findFirst({
    where: {
      id: String(integrationId), organizationId: workspace.organization.id, enabled: true,
      kind: { in: ["GITHUB", "GITLAB", "JIRA", "LINEAR"] },
      OR: [{ projectId: null }, { projectId: issue?.projectId }],
    },
  });
  if (!issue || !integration) return unavailable;
  await prisma.$transaction(async (tx) => {
    const ticket = await tx.issueTicket.upsert({
      where: { issueId_integrationId: { issueId: id, integrationId: integration.id } },
      create: { issueId: id, integrationId: integration.id },
      update: { error: null },
    });
    if (ticket.externalId) return;
    // Two clicks still make one ticket.
    const waiting = await tx.delivery.count({ where: { kind: "ticket", target: ticket.id, deliveredAt: null, failedAt: null } });
    if (!waiting)
      await tx.delivery.create({
        data: { organizationId: workspace.organization.id, kind: "ticket", target: ticket.id, payload: {} },
      });
  });
  return refreshed();
}
