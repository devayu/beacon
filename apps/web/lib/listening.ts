import { voiceClips, type SpokenBox, type SpokenFinding, type SpokenPage, type VoiceTiming } from "@beacon/core";

// What an element is, rather than its text.
const roleSaid =
  /^(heading \d|(visited |same page |image )?link|(toggle |menu )?button( heading \d)?|image|entry|editable.*|read only|combo box|check ?box|radio button|(not )?(checked|selected|pressed)|expanded|collapsed|list with .*|table with .*|leaving .*|banner|navigation|main|content info|region|landmark|separator|clickable|notification|blank|code|block quote|document web|\d+ of \d+)\.?$/i;

/** One place the reader stopped at, and all that was said there. */
export type Part = {
  text: string;
  role: string;
  box?: SpokenBox;
  also: SpokenBox[];
  findings: SpokenFinding[];
  words: number;
  /** Seconds, at normal speed. */
  start: number;
  end: number;
  /** Quiet time at the end, to take in a mismatch. */
  hold: number;
};

export function getParts(page: SpokenPage): Part[] {
  const stops = page.stops[0]?.from === 0 ? page.stops : [{ from: 0 }, ...page.stops];
  const shift = stops.length - page.stops.length;
  let start = 0;
  return stops.flatMap((stop: SpokenPage["stops"][number], i) => {
    const said = page.phrases.slice(stop.from, stops[i + 1]?.from ?? page.phrases.length);
    if (!said.length) return [];
    // Orca often names a link and then reads the same words inside it.
    const texts = said.filter((phrase) => !roleSaid.test(phrase)).filter((phrase, n, all) => phrase !== all[n - 1]);
    const roles = said.filter((phrase) => roleSaid.test(phrase) && !/^leaving/i.test(phrase));
    const findings = page.findings.filter((finding) => finding.stop === i - shift);
    // A bare “button” is all there is to hear about one without a name.
    const text = texts.join(" ") || roles.join(", ") || said.join(" ");
    const role = texts.length ? roles.join(", ") : "";
    const words = text.split(/\s+/).length;
    const hold = findings.length ? 2.4 : 0;
    const part = { text, role, box: stop.box, also: stop.also ?? [], findings, words, hold, start, end: start + lead + words * 0.3 + (role ? 0.4 : 0) + hold };
    start = part.end;
    return [part];
  });
}

export const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

export const speeds = [1, 1.5, 2, 3];
type Frame = (time: { now: number; dt: number }) => boolean | void;
export const humanVoices = ["george", "sarah"] as const;
export type HumanVoice = (typeof humanVoices)[number];
export const isHuman = (voice: unknown): voice is HumanVoice => humanVoices.some((each) => each === voice);
export type Voice = HumanVoice | "computer" | "off";
type Snapshot = {
  index: number; playing: boolean; ended: boolean; speed: number; voice: Voice;
  /** Waiting for the human voice for long enough to say so. */
  loading: boolean;
  /** The human voice didn't answer, so the computer's is reading. */
  failed: boolean;
};
type Clip = { url: string; times: VoiceTiming[] };
// Lets the browser play sound later, once this one was started by a click.
const silence = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=";
// Time before the first word and after the last, in what's drawn.
const lead = 0.35;

/** Plays a reading back. Everything that moves hangs off its one frame loop,
 * which stops by itself once nothing needs another frame. */
export class ReadingPlayer {
  time = 0;
  readonly parts: Part[];
  readonly length: number;
  private state: Snapshot;
  private listeners = new Set<() => void>();
  private frames = new Set<Frame>();
  private request = 0;
  private last = 0;
  private utterance: SpeechSynthesisUtterance | null = null;
  private saidAt = 0;
  private starts: number[];
  private resume: { index: number; at: number } | null = null;
  private clips = new Map<string, Promise<Clip | null>>();
  private audio: HTMLAudioElement | null = null;
  /** The human voice's part of the work: waiting for a clip, or playing one. */
  private human: { state: "waiting" } | { state: "speaking"; clip: Clip; n: number; first: number } | null = null;

  /** With an address to get it from, a human voice reads. Otherwise the computer's own does. */
  constructor(readonly page: SpokenPage, readonly humanFrom?: string) {
    this.parts = getParts(page);
    this.length = this.parts.at(-1)?.end ?? 0;
    this.starts = voiceClips(this.parts);
    const saved = typeof localStorage === "undefined" ? null : localStorage.getItem("beacon-listen");
    const [speed, voice] = (saved ?? "").split(",");
    this.state = {
      index: 0, playing: false, ended: false, loading: false, failed: false,
      speed: speeds.includes(Number(speed)) ? Number(speed) : 1,
      voice: isHuman(voice) || voice === "computer" || voice === "off" ? voice : humanVoices[0],
    };
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };
  get = () => this.state;
  /** Whether the human voice is the one to use now. */
  private get byHuman() {
    return isHuman(this.state.voice) && !!this.humanFrom && !this.state.failed;
  }
  private set(change: Partial<Snapshot>) {
    this.state = { ...this.state, ...change };
    this.listeners.forEach((listener) => listener());
    this.wake();
  }
  private save() {
    try {
      localStorage.setItem("beacon-listen", `${this.state.speed},${this.state.voice}`);
    } catch {
      // Private windows can refuse. The choice then lasts until the page closes.
    }
  }

  /** Runs on every frame while something is moving. Return true to keep going. */
  onFrame(frame: Frame) {
    this.frames.add(frame);
    this.wake();
    return () => void this.frames.delete(frame);
  }
  wake = () => {
    if (this.request || !this.frames.size) return;
    this.last = performance.now();
    this.request = requestAnimationFrame(this.tick);
  };
  private tick = (now: number) => {
    this.request = 0;
    // A tab that was in the background picks up where it left off.
    const dt = Math.min(0.1, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    this.advance(dt);
    let more = this.state.playing;
    for (const frame of this.frames) more = frame({ now: now / 1000, dt }) === true || more;
    if (more && !this.request && this.frames.size) this.request = requestAnimationFrame(this.tick);
  };

  private advance(dt: number) {
    const { playing, speed, index } = this.state;
    const part = this.parts[index];
    if (!playing || !part || this.human?.state === "waiting") return;
    if (this.human) {
      if (this.follow(part, index)) return;
    } else this.time += dt * speed;
    if (this.utterance) {
      const waited = performance.now() - this.saidAt;
      const expected = ((part.end - part.start) / speed) * 1000;
      // The light waits for the voice, unless the voice has gone missing.
      if (waited < expected * 3 + 4000) this.time = Math.min(this.time, part.end - part.hold - 0.01);
      else this.hush();
    }
    if (this.time < part.end) return;
    if (index === this.parts.length - 1) {
      this.time = this.length;
      this.hush();
      this.set({ playing: false, ended: true });
    } else {
      this.time = this.parts[index + 1]!.start;
      this.set({ index: index + 1 });
      // Within a clip the voice just carries on.
      if (this.human?.state !== "speaking" || !this.human.clip.times[index + 1 - this.human.first] || this.audio?.paused) this.speak();
    }
  }

  /** Puts the light where the human voice is. True while it's still on this part. */
  private follow(part: Part, index: number) {
    if (this.human?.state !== "speaking" || !this.audio) return false;
    const { clip, first } = this.human;
    const timing = clip.times[index - first];
    if (!timing) return false;
    const { words, end } = timing;
    const quiet = part.end - part.hold;
    // Already past the last word, taking in a mismatch.
    if (this.audio.paused && this.time >= quiet) {
      this.time += (performance.now() - this.saidAt) / 1000 * this.state.speed;
      this.saidAt = performance.now();
      return this.time < part.end;
    }
    // Something else stopped it, such as a button on a headset.
    if (this.audio.paused && !this.audio.ended) {
      this.pause();
      return true;
    }
    const at = this.audio.ended ? Infinity : this.audio.currentTime;
    if (at < end) {
      const speaking = quiet - part.start - lead;
      const n = words.findIndex((until) => at < until);
      const from = n > 0 ? words[n - 1]! : n ? words.at(-1)! : timing.start;
      const until = n < 0 ? end : words[n]!;
      const through = Math.min(1, Math.max(0, (at - from) / (until - from || 1)));
      const to = n < 0 ? quiet - lead + lead * through : part.start + (speaking * (n + through)) / part.words;
      this.time = Math.min(quiet - 0.01, Math.max(part.start, to));
      return true;
    }
    if (part.hold) {
      this.audio.pause();
      this.time = quiet;
      this.saidAt = performance.now();
      return true;
    }
    // The next part takes over as it starts, so nothing jumps in the pause between.
    const next = clip.times[index + 1 - first];
    this.time = quiet - 0.01;
    if (next && at < next.start) return true;
    if (!next && !this.audio.ended) return true;
    this.time = part.end;
    return false;
  }

  /** Fetches the first words while someone is about to press play. */
  prepare = () => {
    if (this.byHuman && this.starts.length) void this.clip(0);
  };
  play = () => {
    if (this.byHuman && !this.audio) {
      this.audio = new Audio(silence);
      this.audio.play().catch(() => {});
    }
    const { ended } = this.state;
    if (ended) this.time = 0;
    this.set({ playing: true, ...(ended ? { ended: false, index: 0 } : {}) });
    this.speak();
  };
  pause = () => {
    // Pick up mid-sentence, not from the top of a long paragraph.
    this.resume = this.human?.state === "speaking" && this.audio ? { index: this.state.index, at: this.audio.currentTime } : null;
    this.hush();
    this.set({ playing: false });
  };
  toggle = () => (this.state.playing ? this.pause() : this.play());
  seek = (index: number) => {
    const to = Math.max(0, Math.min(this.parts.length - 1, index));
    this.time = this.parts[to]?.start ?? 0;
    this.resume = null;
    this.set({ index: to, ended: false });
    // Dragging passes many places. Only ask for the voice where it stops.
    this.speak(250);
  };
  setSpeed = (speed: number) => {
    this.set({ speed });
    this.save();
    if (this.human?.state === "speaking" && this.audio) this.audio.playbackRate = speed;
    else if (!this.human) this.speak();
  };
  setVoice = (voice: Voice) => {
    // Choosing it again is how to give the human voice another try.
    this.set({ voice, failed: false });
    this.resume = null;
    this.save();
    if (this.state.playing) this.play();
  };
  stop = () => {
    this.hush();
    cancelAnimationFrame(this.request);
    this.request = 0;
    this.time = 0;
    this.clips.forEach((clip) => void clip.then((made) => made && URL.revokeObjectURL(made.url)));
    this.clips.clear();
    this.resume = null;
    this.set({ playing: false, ended: false, failed: false, index: 0 });
  };

  private hush() {
    this.utterance = null;
    this.human = null;
    this.audio?.pause();
    if (this.state.loading) this.set({ loading: false });
    if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel();
  }

  private clipFrom = (n: number) => `${this.humanFrom}/${n}?voice=${this.state.voice}`;
  private clip(n: number) {
    const from = this.clipFrom(n);
    let clip = this.clips.get(from);
    if (!clip) {
      clip = fetch(from, { signal: AbortSignal.timeout(30_000) })
        .then(async (response) => {
          if (!response.ok) return null;
          const { audio, times } = (await response.json()) as { audio: string; times: VoiceTiming[] };
          const bytes = Uint8Array.from(atob(audio), (char) => char.charCodeAt(0));
          return { url: URL.createObjectURL(new Blob([bytes], { type: "audio/mpeg" })), times };
        })
        .catch(() => null);
      this.clips.set(from, clip);
      // One that failed can be asked for again.
      void clip.then((made) => made || this.clips.delete(from));
    }
    return clip;
  }
  private async speakHuman(wait: number) {
    const mine: ReadingPlayer["human"] = { state: "waiting" };
    this.human = mine;
    const { index } = this.state;
    const n = this.starts.findLastIndex((from) => from <= index);
    const first = this.starts[n]!;
    const slow = setTimeout(() => this.human === mine && this.set({ loading: true }), 500);
    if (wait && !this.clips.has(this.clipFrom(n))) await new Promise((resolve) => setTimeout(resolve, wait));
    if (this.human !== mine) return clearTimeout(slow);
    const clip = await this.clip(n);
    clearTimeout(slow);
    if (this.human !== mine || !this.audio) return;
    try {
      if (!clip) throw new Error("No voice");
      const { audio, resume } = this;
      if (audio.src !== clip.url) {
        audio.src = clip.url;
        await new Promise((ready, broken) => {
          audio.onloadedmetadata = ready;
          audio.onerror = broken;
        });
        if (this.human !== mine) return;
      }
      audio.currentTime = resume?.index === index ? resume.at : clip.times[index - first]!.start;
      audio.playbackRate = this.state.speed;
      this.resume = null;
      await this.audio.play();
    } catch {
      if (this.human !== mine) return;
      this.set({ failed: true });
      return this.speak();
    }
    if (this.human !== mine) return;
    this.human = { state: "speaking", clip, n, first };
    this.set({ loading: false });
    // Have the next one ready before this one ends.
    if (n + 1 < this.starts.length) void this.clip(n + 1);
  }

  private speak(wait = 0) {
    this.hush();
    const { playing, voice, speed, index } = this.state;
    const part = this.parts[index];
    if (!playing || voice === "off" || !part) return;
    if (this.byHuman) return void this.speakHuman(wait);
    if (typeof speechSynthesis === "undefined") return;
    const lang = this.page.lang || document.documentElement.lang || "en";
    const local = speechSynthesis.getVoices().filter((voice) => voice.lang.replace("_", "-").toLowerCase().startsWith(lang.slice(0, 2).toLowerCase()));
    // No voice for this language: captions carry it, at their own pace.
    if (!local.length) return;
    const utterance = new SpeechSynthesisUtterance([part.text, part.role].filter(Boolean).join(", "));
    // One that runs on this computer starts at once, and nothing is sent away.
    utterance.voice = local.find((voice) => voice.localService && voice.default) ?? local.find((voice) => voice.localService) ?? null;
    if (!utterance.voice) return;
    utterance.lang = utterance.voice.lang;
    utterance.rate = Math.min(4, 1.1 * speed);
    utterance.onend = () => {
      if (this.utterance !== utterance) return;
      this.utterance = null;
      // Over in no time means nothing was said, so the captions keep their own pace.
      const heard = (performance.now() - this.saidAt) / 1000;
      if (heard > ((part.end - part.start - part.hold) / speed) * 0.25) this.time = Math.max(this.time, part.end - part.hold - 0.08);
    };
    utterance.onerror = () => {
      if (this.utterance === utterance) this.utterance = null;
    };
    this.utterance = utterance;
    this.saidAt = performance.now();
    speechSynthesis.speak(utterance);
  }

  /** How loud it is right now, 0 to 1. Drawn, not measured. */
  get level() {
    const part = this.parts[this.state.index];
    if (!this.state.playing || !part || this.time > part.end - part.hold - 0.15 || this.human?.state === "waiting") return 0;
    const t = this.time - part.start;
    return Math.min(1, t * 8) * (0.55 + 0.3 * Math.sin(t * 21) + 0.15 * Math.sin(t * 34 + 1));
  }
}
