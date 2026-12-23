/** Splits a textarea into its values, without blanks or repeats. */
export function lines(value: FormDataEntryValue | null, separator: RegExp = /[\r\n]+/) {
  return [...new Set(String(value ?? "").split(separator).map((line) => line.trim()).filter(Boolean))].slice(0, 200);
}

/** An empty field means "not set". Anything out of range is an error. */
export function optionalNumber(value: FormDataEntryValue | null, min: number, max: number) {
  const text = String(value ?? "").trim();
  if (!text) return null;
  const number = Number(text);
  return Number.isInteger(number) && number >= min && number <= max ? number : new RangeError();
}

/** NAME=value or Name: value, one a line. */
export function pairs(value: FormDataEntryValue | null, separator: "=" | ":") {
  const found: Record<string, string> = {};
  for (const line of lines(value)) {
    const at = line.indexOf(separator);
    if (at < 1) return null;
    found[line.slice(0, at).trim()] = line.slice(at + 1).trim();
  }
  return found;
}
