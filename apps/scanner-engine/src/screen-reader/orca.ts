import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { orca } from "@guidepup/guidepup";
import { logger } from "@beacon/logger";

const run = promisify(execFile);
export const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

const record = join(tmpdir(), "beacon-speech.jsonl");
// Orca repeats each key it hears. What it says about the page comes after.
const echoes: Record<string, string> = { Tab: "tab", Enter: "return", Space: "space" };
// About the browser, not the page.
const noise = /^(tab|return|space|escape|browse mode|focus mode|.* - chromium.*|to get missing image descriptions, open the context menu\.?)$/i;
const longestReading = 60_000;
const mostPhrases = 2500;

/** What going on brought that wasn't said just before. Orca picks up from the
 * start of a line, and a footer in columns can be one very long line. */
export function newPhrases(said: string[], more: string[]) {
  const recent = new Set(said.slice(-2 * more.length - 20));
  const unknown = more.findIndex((phrase) => !recent.has(phrase));
  if (unknown < 0) return [];
  if (unknown >= 8) return more.slice(unknown);
  let size = Math.min(said.length, more.length);
  while (size && !more.slice(0, size).every((phrase, i) => phrase === said[said.length - size + i])) size--;
  return more.slice(size);
}

/** One Orca, on this container's own screen. Only one can run at a time. */
export class ScreenReader {
  // Guidepup's own number comes first: 0.3.0-51.2.
  readonly name = `Orca ${orca.version.split("-").pop()}`;
  private secret = randomUUID();
  private unanswered = 0;

  async start() {
    this.unanswered = 0;
    process.env.ORCA_TEST_RPC_SECRET = this.secret;
    await orca.start({ capture: false });
    // Its on-screen text takes focus from the page and gets read out as well.
    await this.ask("ToggleMonitor", "false");
    await this.forget();
  }

  /** A page can make Orca stop answering, and then every later page fails too. */
  async restart() {
    logger.warn("Restarting the screen reader");
    await run("pkill", ["-9", "-x", "orca"]).catch(() => undefined);
    await Promise.race([orca.stop().catch(() => undefined), sleep(8000)]);
    await this.start();
  }

  stop() {
    return Promise.race([orca.stop().catch(() => undefined), sleep(5000)]);
  }

  /** Empties the record of what was said, so pages never mix. */
  async forget() {
    await this.ask("SetLogFileForTesting", this.secret, record);
  }

  private ask(method: string, ...args: string[]) {
    return run(
      "gdbus",
      ["call", "--session", "--dest", "org.gnome.Orca1.Service", "--object-path", "/org/gnome/Orca1/Service/SpeechPresenter",
        "--method", `org.gnome.Orca1.SpeechPresenter.${method}`, ...args],
      { timeout: 10_000 },
    ).catch(() => {
      // The command holds the secret, so it stays out of the error.
      throw new Error("No reply from the screen reader");
    });
  }

  private spoken(): string[] {
    try {
      return readFileSync(record, "utf8")
        .split("\n")
        .filter((line) => line.endsWith("}"))
        .map((line) => JSON.parse(line) as { kind: string; text: string })
        .filter((line) => line.kind === "speech")
        .map((line) => line.text);
    } catch {
      return [];
    }
  }

  /** Does one thing and returns what was said about it, once it goes quiet. */
  private async say(action: () => Promise<unknown>, echo?: string, quiet = 450) {
    const size = () => {
      try {
        return statSync(record).size;
      } catch {
        return 0;
      }
    };
    const from = { size: size(), phrases: this.spoken().length };
    let known = from.size;
    await action();
    const start = Date.now();
    let last = start;
    // A key always gets its echo, so silence before that only means Orca is busy.
    const unheard = () => !!echo && known === from.size && Date.now() - start < 3000;
    while ((unheard() || Date.now() - last < quiet) && Date.now() - start < 15_000) {
      await sleep(30);
      const now = size();
      if (now !== known) {
        known = now;
        last = Date.now();
      }
    }
    if (echo) this.unanswered = known === from.size ? this.unanswered + 1 : 0;
    // A reader that hangs looks just like a page with nothing to say.
    if (this.unanswered >= 3) throw new Error("No reply from the screen reader");
    const said = this.spoken().slice(from.phrases).map((phrase) => phrase.trim());
    const after = echo ? said.findIndex((phrase) => phrase.toLowerCase() === echo) + 1 : 0;
    return said.slice(after).filter((phrase) => phrase && phrase !== "\ufffc" && !noise.test(phrase));
  }

  /** Presses a real key, as a person would. */
  press(key: "Tab" | "Enter" | "Space") {
    return this.say(() => orca.press(key, { capture: false }), echoes[key], key === "Tab" ? 350 : 700);
  }

  /** Reads the page from top to bottom, until going on brings nothing new `sure` times. */
  async readAll(sure = 3) {
    const { CaretNavigator, SayAllPresenter } = orca.keyboardCommands;
    const deadline = Date.now() + longestReading;
    const perform = (command: Parameters<typeof orca.perform>[0], quiet?: number) =>
      this.say(() => orca.perform(command, { capture: false }), undefined, quiet);
    const phrases = await perform(CaretNavigator.StartOfFile);
    const keep = (more: string[]) => phrases.push(...newPhrases(phrases, more)) > known;
    let known = phrases.length;
    // Movement on the page can cut the reading short, and a big table can make
    // Orca pause. It's only the end once going on brings nothing new, repeatedly.
    for (let quiet = 0; quiet < sure; ) {
      if (Date.now() > deadline || phrases.length > mostPhrases) return { phrases, cutShort: true };
      known = phrases.length;
      // One line down gets past whatever it may be stuck on.
      const more = keep(await perform(SayAllPresenter.SayAll, 700)) || keep(await perform(CaretNavigator.NextLine));
      quiet = more ? 0 : quiet + 1;
    }
    return { phrases, cutShort: false };
  }
}
