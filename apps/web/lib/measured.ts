type Measured = { expected: string; observed: string } | null;
const text = (value: unknown) => (typeof value === "string" || typeof value === "number" ? String(value) : undefined);

/** What the rule asked for next to what was on the page. */
export function measured(data: Record<string, unknown> | undefined, summary?: string): Measured {
  const ratio = text(data?.contrastRatio);
  if (ratio) {
    const wanted = text(data?.expectedContrastRatio)?.replace(/:1$/, "");
    const colors = [text(data?.fgColor), text(data?.bgColor)].filter(Boolean).join(" on ");
    const font = [text(data?.fontSize), text(data?.fontWeight)].filter(Boolean).join(", ");
    return {
      expected: wanted ? `Contrast of at least ${wanted}:1${font ? ` for ${font} text` : ""}` : "More contrast between the text and its background",
      observed: `${ratio}:1${colors ? `, ${colors}` : ""}`,
    };
  }
  const width = text(data?.width);
  const height = text(data?.height);
  if (width && height && text(data?.minSize))
    return { expected: `A target of at least ${text(data!.minSize)} by ${text(data!.minSize)} px, or space around it`, observed: `${width} by ${height} px` };
  // axe lists the ways to pass after its "Fix any of the following" line.
  const lines = summary?.split("\n").map((line) => line.trim()).filter(Boolean) ?? [];
  const problem = lines.find((line) => !/^fix (any|all)/i.test(line));
  return problem ? { expected: "", observed: problem } : null;
}
