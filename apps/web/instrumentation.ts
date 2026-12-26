import type { Instrumentation } from "next";

/** Crashes while a page, action or API answer is made. The route's pattern is sent, not the address someone opened. */
export const onRequestError: Instrumentation.onRequestError = async (error, _request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { report } = await import("@beacon/logger");
  report(error, `${context.routeType} ${context.routePath}`);
};
