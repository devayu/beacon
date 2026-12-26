/** What a voice reads out for one stop: the text, then what kind of thing it is. */
export type VoiceLine = { text: string; role: string };
/** Seconds from the start of a clip. */
export type VoiceTiming = { start: number; words: number[]; end: number };

/** A sentence can wrap over several lines, or have a link in the middle. */
const continues = (line: VoiceLine, before?: VoiceLine) =>
  !!before && /^\p{Ll}/u.test(line.text) && !/[.!?…]$/.test(before.text);

/** Where each clip starts. Short lines sound natural only when they are spoken
 * together, so a clip holds several. Clips start again at headings, so a change
 * on the page alters the clip it is in and leaves the rest saved. */
export function voiceClips(lines: VoiceLine[]): number[] {
  const starts: number[] = [];
  let size = Infinity;
  lines.forEach((line, i) => {
    const next = line.text.length + line.role.length;
    // The first clip is short, because someone is waiting for it.
    const full = starts.length === 1 ? 120 : 420;
    const ready = size >= full || size + next > full * 1.6 || (size >= full / 2 && /heading/i.test(line.role));
    // Not in the middle of a sentence, unless it never seems to end.
    if (ready && (size > full * 3 || !continues(line, lines[i - 1]))) {
      starts.push(i);
      size = 0;
    }
    size += next;
  });
  return starts;
}

/** The words to speak, and where each one ends, counted in whole characters. */
export function voiceScript(lines: VoiceLine[]) {
  let text = "";
  let length = 0;
  const add = (more: string) => {
    text += more;
    length += [...more].length;
  };
  const marks = lines.map((line, i) => {
    const { text: said, role } = line;
    const joined = continues(line, lines[i - 1]);
    if (i) add(!joined ? "\n\n" : lines[i - 1]!.role ? ", " : " ");
    const start = length;
    const words = said.split(/\s+/).map((word, n) => {
      // Brackets are stage directions to the voice. Text from a page must not be able to give any.
      const plain = word.replace(/[[\]<>{}]/g, "");
      if (plain) add((n && length > start ? " " : "") + plain);
      return length;
    });
    if (role) add((length > start ? ", " : "") + role);
    const next = lines[i + 1];
    if (!(next && continues(next, line)) && !/[.,:;!?…。！？]$/.test(text)) add(".");
    return { start, words, end: length };
  });
  return { text, length, marks };
}

/** Turns character times from the voice into times for each line and word. */
export function voiceTimings(
  { marks, length }: ReturnType<typeof voiceScript>,
  starts: number[],
  ends: number[],
): VoiceTiming[] {
  const duration = ends.at(-1) ?? 0;
  // Without a time for every character, spread the words evenly.
  const exact = starts.length === length && ends.length === length;
  const startOf = (at: number) => (exact ? (starts[at] ?? duration) : (at / length) * duration);
  const endOf = (at: number) => (at <= 0 ? 0 : exact ? (ends[at - 1] ?? duration) : (at / length) * duration);
  return marks.map(({ start, words, end }) => ({ start: startOf(start), words: words.map(endOf), end: endOf(end) }));
}
