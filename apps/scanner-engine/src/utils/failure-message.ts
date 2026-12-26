import { UnrecoverableError } from "bullmq";
import { BlockedError } from "../types";

/** What went wrong, without the browser's call log. */
export function failureMessage(error: unknown) {
  const text = error instanceof Error ? error.message : "";
  if (/ERR_NAME_NOT_RESOLVED/.test(text)) return "This address doesn’t exist.";
  if (/ERR_CONNECTION|ERR_ADDRESS_UNREACHABLE|ERR_EMPTY_RESPONSE|ERR_TUNNEL|ERR_PROXY/.test(text)) return "The site refused the connection.";
  if (/ERR_CERT|ERR_SSL/.test(text)) return "The site’s security certificate isn’t valid.";
  if (/ERR_BLOCKED_BY_CLIENT/.test(text)) return "The page went to a site that isn’t approved for this environment.";
  if (/ERR_TOO_MANY_REDIRECTS/.test(text)) return "The page keeps redirecting.";
  if (/Timeout .*exceeded/.test(text)) return "The page took too long to load.";
  return text.split("\n")[0]!.slice(0, 500) || "The scan failed.";
}

/** The page or its site is the reason, not Beacon. Nobody here has to look at it. */
export const sitesFault = (error: unknown) =>
  error instanceof BlockedError || error instanceof UnrecoverableError ||
  (error instanceof Error && /\bERR_[A-Z_]+|Timeout .*exceeded/.test(error.message));
