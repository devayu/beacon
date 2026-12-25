import type { SpokenBox, SpokenFinding, SpokenPage } from "@beacon/core";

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
    const part = { text, role, box: stop.box, also: stop.also ?? [], findings, words, hold, start, end: start + 0.35 + words * 0.3 + (role ? 0.4 : 0) + hold };
    start = part.end;
    return [part];
  });
}

export const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

export const speeds = [1, 1.5, 2, 3];
type Frame = (time: { now: number; dt: number }) => boolean | void;
type Snapshot = { index: number; playing: boolean; ended: boolean; speed: number; sound: boolean; canSpeak: boolean };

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

  constructor(readonly page: SpokenPage) {
    this.parts = getParts(page);
    this.length = this.parts.at(-1)?.end ?? 0;
    const saved = typeof localStorage === "undefined" ? null : localStorage.getItem("beacon-listen");
    const [speed, sound] = (saved ?? "1,on").split(",");
    this.state = {
      index: 0, playing: false, ended: false, canSpeak: false,
      speed: speeds.includes(Number(speed)) ? Number(speed) : 1,
      sound: sound !== "off",
    };
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };
  get = () => this.state;
  private set(change: Partial<Snapshot>) {
    this.state = { ...this.state, ...change };
    this.listeners.forEach((listener) => listener());
    this.wake();
  }
  private save() {
    try {
      localStorage.setItem("beacon-listen", `${this.state.speed},${this.state.sound ? "on" : "off"}`);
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
    if (!playing || !part) return;
    this.time += dt * speed;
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
      this.set({ playing: false, ended: true });
    } else {
      this.time = this.parts[index + 1]!.start;
      this.set({ index: index + 1 });
      this.speak();
    }
  }

  play = () => {
    if (this.state.ended) this.time = 0;
    this.set({ playing: true, canSpeak: typeof speechSynthesis !== "undefined", ...(this.state.ended ? { ended: false, index: 0 } : {}) });
    this.speak();
  };
  pause = () => {
    this.hush();
    this.set({ playing: false });
  };
  toggle = () => (this.state.playing ? this.pause() : this.play());
  seek = (index: number) => {
    const to = Math.max(0, Math.min(this.parts.length - 1, index));
    this.time = this.parts[to]?.start ?? 0;
    this.set({ index: to, ended: false });
    this.speak();
  };
  setSpeed = (speed: number) => {
    this.set({ speed });
    this.save();
    this.speak();
  };
  setSound = (sound: boolean) => {
    this.set({ sound });
    this.save();
    this.speak();
  };
  stop = () => {
    this.hush();
    cancelAnimationFrame(this.request);
    this.request = 0;
    this.time = 0;
    this.set({ playing: false, ended: false, index: 0 });
  };

  private hush() {
    this.utterance = null;
    if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel();
  }
  private speak() {
    this.hush();
    const { playing, sound, speed, index } = this.state;
    const part = this.parts[index];
    if (!playing || !sound || !part || typeof speechSynthesis === "undefined") return;
    const lang = this.page.lang || document.documentElement.lang || "en";
    const voices = speechSynthesis.getVoices().filter((voice) => voice.lang.replace("_", "-").toLowerCase().startsWith(lang.slice(0, 2).toLowerCase()));
    // No voice for this language: captions carry it, at their own pace.
    if (!voices.length) return;
    const utterance = new SpeechSynthesisUtterance([part.text, part.role].filter(Boolean).join(", "));
    // One that runs on this computer starts at once, and nothing is sent away.
    utterance.voice = voices.find((voice) => voice.localService && voice.default) ?? voices.find((voice) => voice.localService) ?? null;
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
    if (!this.state.playing || !part || this.time > part.end - part.hold - 0.15) return 0;
    const t = this.time - part.start;
    return Math.min(1, t * 8) * (0.55 + 0.3 * Math.sin(t * 21) + 0.15 * Math.sin(t * 34 + 1));
  }
}
