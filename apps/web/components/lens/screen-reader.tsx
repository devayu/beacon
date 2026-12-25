"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown } from "lucide-react";
import { criterion, spokenChecks, type SpokenFinding, type SpokenKind } from "@beacon/core";
import type { Reading } from "@/app/dal/overview/get-last-runs";

// What an element is, rather than its text. Kept on its own line: a bare
// “button” is how an unnamed one sounds.
const roleSaid =
  /^(heading \d|(visited |same page |image )?link|(toggle |menu )?button|image|entry|editable.*|combo box|check ?box|radio button|(not )?(checked|selected|pressed)|expanded|collapsed|list with .*|table with .*|leaving .*|banner|navigation|main|content info|region|landmark|separator|clickable|document web|\d+ of \d+)\.?$/i;

/** What a screen reader said about the page. It never costs points. */
export function LensSpoken({ reading, visitor, open }: { reading: Reading | null; visitor: boolean; open: boolean }) {
  const router = useRouter();
  const waiting = reading?.state === "waiting";
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => router.refresh(), 5000);
    return () => clearInterval(timer);
  }, [waiting, router]);

  if (!reading) return null;
  if (reading.state !== "done")
    return (
      <div className="ld-analysis lens-extra">
        <p className="spoken-head" role="status">
          <strong>Screen reader</strong>
          <span>{waiting ? "Listening…" : "Not checked"}</span>
        </p>
        <p>
          {waiting
            ? "A screen reader is reading this page aloud. The result appears here in a minute or two."
            : `${reading.error} Scan the page again to retry.`}
        </p>
      </div>
    );

  const { page } = reading;
  const groups = Map.groupBy(page.findings, (finding) => finding.kind);
  return (
    <details className="ld-analysis lens-extra" open={open}>
      <summary>
        <strong>Screen reader</strong>
        <span>{page.findings.length || "Nothing to check"}</span>
        <ChevronDown size={16} aria-hidden />
      </summary>
      <p>
        {page.findings.length
          ? `${page.reader} read this page aloud. What it said doesn’t match what the page shows here, so check these by hand. They don’t affect the score.`
          : `${page.reader} read this page aloud, and what it said matched what the page shows.`}
      </p>
      {[...groups].map(([kind, findings]) => (
        <Findings key={kind} kind={kind} findings={findings} />
      ))}
      <Transcript phrases={page.phrases} cutShort={page.cutShort} />
      <Controls page={page} visitor={visitor} />
    </details>
  );
}

function Findings({ kind, findings }: { kind: SpokenKind; findings: SpokenFinding[] }) {
  const check = spokenChecks[kind];
  return (
    <details className="ld-details">
      <summary>
        {check.title} ({findings.length})
      </summary>
      <p>
        {check.fix} WCAG {check.criterion} {criterion(check.criterion)?.name}.
      </p>
      {findings.map((finding, index) => (
        <dl key={index} className="measured well">
          {finding.pressed && (
            <div>
              <dt>Pressed</dt>
              <dd>{finding.pressed}</dd>
            </div>
          )}
          <div>
            <dt>On screen</dt>
            <dd>{finding.seen || "No visible text"}</dd>
          </div>
          <div>
            <dt>Heard</dt>
            <dd>{finding.heard.length ? finding.heard.join(", ") : "Nothing"}</dd>
          </div>
        </dl>
      ))}
    </details>
  );
}

function Transcript({ phrases, cutShort }: { phrases: string[]; cutShort: boolean }) {
  return (
    <details className="ld-details">
      <summary>What was heard ({phrases.length})</summary>
      {/* Scrolls, so the keyboard has to be able to reach it. */}
      <div className="spoken well" role="region" aria-label="What was heard" tabIndex={0}>
        <ol>
          {phrases.map((phrase, index) => (
            <li key={index}>{roleSaid.test(phrase) ? <small>{phrase}</small> : phrase}</li>
          ))}
        </ol>
      </div>
      {cutShort && <p>Beacon stopped listening before the end of the page, so the rest isn’t included.</p>}
    </details>
  );
}

function Controls({ page, visitor }: { page: Extract<Reading, { state: "done" }>["page"]; visitor: boolean }) {
  if (!page.controls.length) return null;
  return (
    <details className="ld-details">
      <summary>
        Heard with the Tab key (
        {page.controls.length < page.controlCount ? `${page.controls.length} of ${page.controlCount}` : page.controlCount})
      </summary>
      <p>
        {page.pressed
          ? "Beacon also pressed the buttons to hear what changed. Nothing was sent or saved."
          : `Buttons weren’t pressed.${visitor ? "" : " To hear what happens when they are, turn on Test hidden states in the website’s settings."}`}
      </p>
      <div className="spoken well" role="region" aria-label="Heard with the Tab key" tabIndex={0}>
        <ol>
          {page.controls.map((control, index) => (
            <li key={index}>{control.heard.length ? control.heard.join(", ") : `${control.name || "Unnamed control"}: nothing heard`}</li>
          ))}
        </ol>
      </div>
    </details>
  );
}
