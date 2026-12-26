const told = new Set<string>();

/** Tells the server about a crash in this browser. `app/api/crash` cleans it before it's kept. */
export function crashed(error: unknown) {
  if (!(error instanceof Error) || error.name === "ChunkLoadError") return;
  // Server errors arrive here without their details, and the server has already reported them.
  if ("digest" in error) return;
  const stack = String(error.stack ?? "").slice(0, 6000);
  // Browser extensions crash inside our pages too.
  if (!stack.includes(location.origin) || told.has(stack) || told.size > 9) return;
  told.add(stack);
  navigator.sendBeacon("/api/crash", JSON.stringify({ name: error.name, message: error.message.slice(0, 1000), stack }));
}
