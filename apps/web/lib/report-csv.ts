import type { ReportData } from "@beacon/db";

/** Spreadsheets run cells that start like a formula, and page content can. */
function cell(value: unknown) {
  let text = value === null || value === undefined ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(text) && typeof value !== "number") text = "'" + text;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}
const table = (head: string[], rows: unknown[][]) => [head, ...rows].map((row) => row.map(cell).join(",")).join("\r\n") + "\r\n";

export function reportCsv(data: ReportData) {
  if (data.kind === "wcag")
    return table(["Criterion", "Name", "Level", "Open automated issues", "Manual result", "Notes"], data.criteria.map((row) => [row.id, row.name, row.level, row.automated, row.manual, row.notes]));
  if (data.kind === "comparison" || data.kind === "executive")
    return table(
      ["Website", "Host", "Client", "Score", "Target", "Pages", "Critical", "Serious", "Moderate", "Minor", "Resolved"],
      data.websites.map((row) => [row.name, row.host, row.client, row.score, row.target, row.pages, row.open.CRITICAL, row.open.SERIOUS, row.open.MODERATE, row.open.MINOR, row.resolved]),
    );
  const hosts = new Map(data.websites.map((site) => [site.id, site.host]));
  return table(
    ["Website", "Where", "Screen size", "Severity", "Issue", "Rule", "WCAG", "Category", "Status", "Reason", "Elements", "Selector", "First seen", "Resolved", "Fix"],
    data.issues.map((row) => [hosts.get(row.projectId), row.place, row.viewport, row.impact.toLowerCase(), row.title, row.rule, row.criteria.join(" "), row.category, row.status, row.reason, row.count, row.selector, row.firstSeen, row.resolved, row.helpUrl]),
  );
}
