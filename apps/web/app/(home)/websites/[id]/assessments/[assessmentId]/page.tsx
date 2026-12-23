import { notFound } from "next/navigation";
import { criteriaFromTags, isStandard, manualChecks, openStatuses, standards } from "@beacon/core";
import { prisma } from "@beacon/db";
import { deleteAssessment, setSignedOff, updateAssessment } from "@/app/actions/assessment";
import { getWebsite } from "@/app/dal/websites";
import { Crumbs, Field, Panel } from "@/components/kit";
import { ActionButton, ActionForm } from "@/components/kit/form";
import { AssessmentChecks } from "@/components/workspace/assessment-checks";
import { Input } from "@/components/ui/input";

export const metadata = { title: "Assessment" };

export default async function AssessmentPage({ params }: { params: Promise<{ id: string; assessmentId: string }> }) {
  const { id, assessmentId } = await params;
  await getWebsite(id);
  const [assessment, issues] = await Promise.all([
    prisma.assessment.findFirst({
      where: { id: assessmentId, projectId: id },
      include: { results: { include: { attachments: { select: { id: true, name: true, type: true }, orderBy: { createdAt: "asc" } } } } },
    }),
    prisma.issue.findMany({ where: { projectId: id, status: { in: openStatuses } }, select: { tags: true } }),
  ]);
  if (!assessment || !isStandard(assessment.standard)) notFound();
  const automated = new Map<string, number>();
  for (const issue of issues) for (const criterion of criteriaFromTags(issue.tags)) automated.set(criterion, (automated.get(criterion) ?? 0) + 1);
  const saved = new Map(assessment.results.map((result) => [result.key, result]));
  const checks = manualChecks(assessment.standard).map((check) => {
    const result = saved.get(check.key);
    return {
      ...check,
      result: result?.result ?? null, notes: result?.notes ?? "", updatedBy: result?.updatedBy,
      files: result?.attachments ?? [],
      issues: check.key.startsWith("wcag.") ? (automated.get(check.key.slice(5)) ?? 0) : 0,
    };
  });
  const done = checks.filter((check) => check.result).length;
  const signed = assessment.signedOffAt;
  return (
    <>
      <Crumbs items={[{ label: "Assessments", href: `/websites/${id}/assessments` }, { label: assessment.title }]} />
      <Panel
        title={assessment.title}
        detail={`${standards[assessment.standard].name} · Audited by ${assessment.auditor} · ${done} of ${checks.length} checks done`}
        action={
          signed ? (
            <ActionButton permission="assess" action={setSignedOff.bind(null, assessmentId, false)} confirm={{ title: "Reopen this assessment?", detail: "The sign-off is removed. Reports already made keep it.", submit: "Reopen" }}>Reopen</ActionButton>
          ) : (
            <ActionButton permission="assess" variant="default" action={setSignedOff.bind(null, assessmentId, true)} done="Assessment signed off">Sign off</ActionButton>
          )
        }
      >
        {signed && <p className="note">Signed off by {assessment.signedOffBy} on {signed.toISOString().slice(0, 10)}. This records what was checked. It isn’t a legal certificate.</p>}
        {!signed && <progress className="progress" max={checks.length} value={done} aria-label="Checks done" />}
      </Panel>
      <AssessmentChecks assessmentId={assessmentId} websiteId={id} checks={checks} locked={!!signed} />
      <Panel title="Scope and summary">
        <ActionForm action={updateAssessment.bind(null, assessmentId)} permission="assess" saved="Assessment saved" variant="secondary">
          <fieldset disabled={!!signed} className="form">
            <Field label="Title"><Input name="title" required defaultValue={assessment.title} maxLength={120} /></Field>
            <Field label="Scope"><textarea name="scope" className="textarea" required defaultValue={assessment.scope} maxLength={2000} /></Field>
            <Field label="Tested with"><Input name="setup" defaultValue={assessment.setup} maxLength={500} /></Field>
            <Field label="Summary" hint="Shown at the top of the WCAG report."><textarea name="summary" className="textarea" defaultValue={assessment.summary} maxLength={5000} /></Field>
          </fieldset>
        </ActionForm>
      </Panel>
      <ActionButton permission="admin" variant="ghost" className="w-fit text-critical" action={deleteAssessment.bind(null, assessmentId)} confirm={{ title: "Delete this assessment?", detail: "Its results and evidence are deleted. You can’t undo this.", submit: "Delete assessment" }}>
        Delete assessment
      </ActionButton>
    </>
  );
}
