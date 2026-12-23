import Link from "next/link";
import { Plus } from "lucide-react";
import { isStandard, manualChecks, standards } from "@beacon/core";
import { prisma } from "@beacon/db";
import { createAssessment } from "@/app/actions/assessment";
import { getWebsite } from "@/app/dal/websites";
import { ScanTime } from "@/components/dashboard/scan-time";
import { Empty, Field, Panel, RowArrow } from "@/components/kit";
import { FormDialog, SelectField } from "@/components/kit/form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export const metadata = { title: "Assessments" };

export default async function AssessmentsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const site = await getWebsite(id);
  const rows = await prisma.assessment.findMany({
    where: { projectId: id },
    orderBy: { createdAt: "desc" },
    include: { results: { where: { result: { not: null } }, select: { result: true, key: true } } },
  });
  return (
    <>
      <Panel
        title="Assessments"
        detail="Automated rules catch some barriers, not all. Record the keyboard, screen reader and WCAG checks a person does, with evidence and a sign-off."
        action={
          <FormDialog
            permission="assess"
            trigger={<Button variant="secondary"><Plus /> New assessment</Button>}
            title="New assessment"
            action={createAssessment.bind(null, id)}
            submit="Start assessment"
            saving="Starting…"
          >
            <Field label="Title"><Input name="title" required maxLength={120} placeholder="December release" autoComplete="off" /></Field>
            <SelectField name="standard" label="Standard" defaultValue={isStandard(site.standard) ? site.standard : "wcag22-aa"} options={Object.entries(standards).map(([value, { name }]) => ({ value, label: name }))} />
            <Field label="Scope" hint="The pages, flows and content types you check."><textarea name="scope" className="textarea" required maxLength={2000} placeholder="Home, search, product page, checkout" /></Field>
            <Field label="Tested with"><Input name="setup" maxLength={500} placeholder="VoiceOver with Safari 26, NVDA with Firefox" autoComplete="off" /></Field>
          </FormDialog>
        }
      />
      {rows.length ? (
        <div className="surface">
          <ul className="list">
            {rows.map((row) => {
              const total = isStandard(row.standard) ? manualChecks(row.standard).length : 0;
              const failed = row.results.filter((item) => item.result === "FAIL").length;
              return (
                <li key={row.id}>
                  <Link href={`/websites/${id}/assessments/${row.id}`} className="site-link">
                    <span className="grow">
                      <b>{row.title}</b>
                      <small>{isStandard(row.standard) ? standards[row.standard].name : row.standard} · {row.auditor} · <ScanTime date={row.createdAt} /></small>
                    </span>
                    <span className="text-[13.5px] text-ink-3">{failed ? `${failed} failed` : ""}</span>
                    <span className="tag">{row.signedOffAt ? "Signed off" : `${row.results.length} of ${total}`}</span>
                    <RowArrow />
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ) : (
        <Empty title="No assessments yet">Start one before a release, or when a customer asks for proof.</Empty>
      )}
    </>
  );
}
