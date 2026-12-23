export const issueStatuses = [
  "DETECTED", "CONFIRMED", "IN_PROGRESS", "PENDING_VERIFICATION", "MANUAL_REVIEW",
  "REOPENED", "RESOLVED", "ACCEPTED_RISK", "FALSE_POSITIVE",
] as const;
export type IssueStatus = (typeof issueStatuses)[number];

export const statusNames: Record<IssueStatus, string> = {
  DETECTED: "Detected",
  CONFIRMED: "Confirmed",
  IN_PROGRESS: "In progress",
  PENDING_VERIFICATION: "Ready to verify",
  MANUAL_REVIEW: "Needs manual review",
  REOPENED: "Reopened",
  RESOLVED: "Resolved",
  ACCEPTED_RISK: "Accepted risk",
  FALSE_POSITIVE: "False positive",
};

export const openStatuses: IssueStatus[] = [
  "DETECTED", "CONFIRMED", "IN_PROGRESS", "PENDING_VERIFICATION", "MANUAL_REVIEW", "REOPENED",
];
/** Set by a person who gave a reason. New scans don't undo these on their own. */
export const dismissedStatuses: IssueStatus[] = ["ACCEPTED_RISK", "FALSE_POSITIVE"];
export const needsReason = (status: IssueStatus) => dismissedStatuses.includes(status);

/** What a scan that still finds the problem does to its status. */
export function statusWhenFound(
  status: IssueStatus,
  { newElements }: { newElements: boolean },
): IssueStatus {
  if (status === "RESOLVED") return "REOPENED";
  // The fix was submitted, and the retest still fails.
  if (status === "PENDING_VERIFICATION") return "REOPENED";
  // A dismissal covers the elements someone looked at, not ones added later.
  if (dismissedStatuses.includes(status) && newElements) return "REOPENED";
  return status;
}

/** What a compatible scan without the problem does. Dismissals keep their reason. */
export function statusWhenGone(status: IssueStatus): IssueStatus {
  return dismissedStatuses.includes(status) ? status : "RESOLVED";
}

export type Comparison = { added: number; resolved: number; unchanged: number };

/** Compares the sets of element signatures from two scans of the same page. */
export function compareSignatures(before: Iterable<string>, after: Iterable<string>): Comparison {
  const old = new Set(before);
  const now = new Set(after);
  let unchanged = 0;
  for (const key of now) if (old.has(key)) unchanged++;
  return { added: now.size - unchanged, resolved: old.size - unchanged, unchanged };
}
