"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { AudioLines, Pause, Play, RotateCcw, Volume2, VolumeX, X } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { criterion, spokenChecks, type SpokenFinding, type SpokenPage } from "@beacon/core";
import type { Reading, ScanHistory } from "@/app/dal/overview/get-last-runs";
import { easeOut } from "@/lib/motion";
import { clock, isHuman, ReadingPlayer, speeds, type Part, type Voice } from "@/lib/listening";

type HumanVoice = NonNullable<ScanHistory["report"]>["humanVoice"];

/** The reading of the report on screen, and whether it's being played. */
export function useListening(reading: Reading | null, reportId?: string, humanVoice: HumanVoice = "off") {
  const router = useRouter();
  const waiting = reading?.state === "waiting";
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => router.refresh(), 5000);
    return () => clearInterval(timer);
  }, [waiting, router]);

  // A refresh brings the same reading as a new object. Don't start over.
  const page = reading?.state === "done" ? reading.page : null;
  const id = page ? reportId : undefined;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const player = useMemo(() => (page?.phrases.length ? new ReadingPlayer(page, humanVoice === "ready" ? `/api/voice/${id}` : undefined) : null), [id]);
  const [openId, setOpenId] = useState<string>();
  const open = !!player && openId === id;
  useEffect(() => () => player?.stop(), [player]);

  const start = useCallback(() => {
    setOpenId(id);
    player?.play();
  }, [player, id]);
  const close = useCallback(() => {
    setOpenId(undefined);
    player?.stop();
  }, [player]);
  return { reading, player, humanVoice, open, start, close };
}
export type Listening = ReturnType<typeof useListening>;

const usePlayer = (player: ReadingPlayer) => useSyncExternalStore(player.subscribe, player.get, player.get);

/** Sits on the canvas: what the reader is doing, then the way in, then the player. */
export function ListenBar({ listening }: { listening: Listening }) {
  const { reading, player, humanVoice, open, start, close } = listening;
  const still = !!useReducedMotion();
  const pill = useRef<HTMLButtonElement>(null);
  if (!reading) return null;
  const count = player?.page.findings.length ?? 0;
  // The same start and end either way, so the server's markup fits. Reduced motion skips the time between.
  const motionProps = {
    initial: { opacity: 0, transform: "translateY(10px) scale(0.96)" },
    animate: { opacity: 1, transform: "translateY(0px) scale(1)" },
    exit: { opacity: 0, transform: "translateY(6px) scale(0.98)", transition: { duration: still ? 0 : 0.16 } },
    transition: { duration: still ? 0 : 0.28, ease: easeOut },
  };
  return (
    <div className="listen">
      <AnimatePresence mode="popLayout" initial={false}>
        {open && player ? (
          <motion.div key="player" {...motionProps}>
            <Player
              player={player}
              humanVoice={humanVoice}
              still={still}
              onClose={() => {
                close();
                requestAnimationFrame(() => pill.current?.focus({ preventScroll: true }));
              }}
            />
          </motion.div>
        ) : player ? (
          <motion.div key="start" {...motionProps}>
            <button ref={pill} type="button" className="listen-pill" onPointerEnter={player.prepare} onClick={start}>
              <AudioLines size={17} aria-hidden />
              Hear this page
              <span className="mono">{clock(player.length)}</span>
              {count > 0 && (
                <span className="listen-count" data-sev="SERIOUS">
                  {count} to check
                </span>
              )}
            </button>
          </motion.div>
        ) : (
          <motion.p key={reading.state} {...motionProps} className="listen-pill" role="status">
            {reading.state === "waiting" ? (
              <>
                <span className="listen-bars" aria-hidden>
                  <i /><i /><i /><i /><i />
                </span>
                A screen reader is reading this page…
              </>
            ) : reading.state === "failed" ? (
              `Screen reader: ${reading.error} Scan the page again to retry.`
            ) : (
              "The screen reader said nothing on this page."
            )}
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  );
}

function Player({ player, humanVoice, still, onClose }: { player: ReadingPlayer; humanVoice: HumanVoice; still: boolean; onClose: () => void }) {
  const { index, playing, ended, speed, loading } = usePlayer(player);
  const toggle = useRef<HTMLButtonElement>(null);
  useEffect(() => toggle.current?.focus({ preventScroll: true }), []);

  // J and K step through what was read, as they do through findings.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || document.querySelector('[role="dialog"], [role="menu"]')) return;
      if (/^(input|textarea|select)$/i.test((event.target as HTMLElement).tagName) && (event.target as HTMLInputElement).type !== "range") return;
      const key = event.key.toLowerCase();
      if (key === "escape") onClose();
      else if (key === "j") player.seek(player.get().index + 1);
      else if (key === "k") player.seek(player.get().index - 1);
      else return;
      event.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [player, onClose]);

  const part = player.parts[index]!;
  return (
    <div className="listen-player" role="group" aria-label="Screen reader playback">
      <Caption key={ended ? "end" : index} player={player} part={part} ended={ended} still={still} loading={loading} />
      <div className="listen-controls">
        <button ref={toggle} type="button" className="listen-play" aria-label={ended ? "Play again" : playing ? "Pause" : "Play"} onClick={player.toggle}>
          {ended ? <RotateCcw size={17} /> : playing ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" />}
        </button>
        <Wave player={player} index={index} />
        <button
          type="button"
          className="listen-speed mono"
          aria-label={`Speed, ${speed} times`}
          title="Speed"
          onClick={() => player.setSpeed(speeds[(speeds.indexOf(speed) + 1) % speeds.length]!)}
        >
          {speed}×
        </button>
        <VoiceMenu player={player} humanVoice={humanVoice} />
        <button type="button" className="icon-action" aria-label="Stop listening" title="Stop listening" onClick={onClose}>
          <X />
        </button>
      </div>
    </div>
  );
}

function VoiceMenu({ player, humanVoice }: { player: ReadingPlayer; humanVoice: HumanVoice }) {
  const { voice, failed } = usePlayer(player);
  const inUse = isHuman(voice) && (humanVoice !== "ready" || failed) ? "computer" : voice;
  const human = (value: Voice, name: string, note: string) => ({
    value, name, disabled: humanVoice === "private",
    note: humanVoice === "private" ? "Only for public pages" : failed ? "Not available right now. Choose to try again." : note,
  });
  const choices: { value: Voice; name: string; note: string; disabled?: boolean }[] = [
    ...(humanVoice === "off" ? [] : [human("george", "George", "Human voice, British"), human("sarah", "Sarah", "Human voice, American")]),
    { value: "computer", name: "Computer voice", note: "Closer to a real screen reader" },
    { value: "off", name: "No voice", note: "Captions only" },
  ];
  return (
    // Not modal, so the page being read can still be scrolled.
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger className="icon-action" aria-label={`Voice: ${choices.find((each) => each.value === inUse)!.name}`} title="Voice">
        {voice === "off" ? <VolumeX /> : <Volume2 />}
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="end" sideOffset={10} className="listen-voices">
        <DropdownMenuRadioGroup value={inUse} onValueChange={(value) => player.setVoice(value as Voice)}>
          {choices.map((each) => (
            <DropdownMenuRadioItem key={each.value} value={each.value} disabled={each.disabled}>
              <span>
                {each.name}
                <small>{each.note}</small>
              </span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function Caption({ player, part, ended, still, loading }: { player: ReadingPlayer; part: Part; ended: boolean; still: boolean; loading: boolean }) {
  const line = useRef<HTMLParagraphElement>(null);
  const words = part.text.split(/\s+/);
  useEffect(() => {
    if (still || ended) return;
    let shown = -1;
    return player.onFrame(() => {
      const speaking = part.end - part.start - part.hold - 0.35;
      const said = Math.ceil(((player.time - part.start) / speaking) * words.length);
      if (said === shown) return;
      shown = said;
      line.current?.querySelectorAll("span").forEach((word, i) => (word.dataset.said = String(i < said)));
    });
  }, [player, part, ended, still, words.length]);

  if (ended)
    return (
      <div className="listen-caption">
        <p>{player.page.cutShort ? "Beacon stopped listening here. The page goes on." : "That’s all a screen reader says here."}</p>
        <small>{player.page.cutShort ? "Below this point, dark only means not heard yet." : "Anything still dark was never read out."}</small>
      </div>
    );
  const finding = part.findings[0];
  return (
    <div className="listen-caption">
      <p ref={line} lang={player.page.lang || undefined}>
        {words.map((word, i) => (
          <span key={i} data-said={still}>
            {word}{" "}
          </span>
        ))}
      </p>
      {loading ? (
        <small>Getting the voice…</small>
      ) : finding ? (
        <small className="listen-wrong" data-sev="SERIOUS">
          {spokenChecks[finding.kind].title}
        </small>
      ) : (
        <small>{part.role || (part.box ? "\u00a0" : "Only heard, not shown")}</small>
      )}
    </div>
  );
}

// The same every time, so the wave belongs to this page.
const noise = (n: number) => {
  const x = Math.sin(n * 127.1) * 43758.5453;
  return x - Math.floor(x);
};

/** The whole reading as one wave. Its shape follows the words, mismatches stand out, and it's also the slider. */
function Wave({ player, index }: { player: ReadingPlayer; index: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const time = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext("2d");
    if (!el || !ctx) return;
    let bars: { height: number; wrong: boolean }[] = [];
    let width = 0;
    const height = 34;
    const layOut = () => {
      width = el.clientWidth;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      el.width = width * dpr;
      el.height = height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const count = Math.max(1, Math.floor(width / 4));
      let at = 0;
      bars = Array.from({ length: count }, (_, i) => {
        const from = (i / count) * player.length;
        const to = ((i + 1) / count) * player.length;
        while (player.parts[at + 1] && player.parts[at]!.end <= from) at++;
        const part = player.parts[at]!;
        let wrong = false;
        for (let n = at; player.parts[n] && player.parts[n]!.start < to; n++) wrong ||= player.parts[n]!.findings.length > 0;
        const through = (from - part.start) / (part.end - part.start);
        return { height: wrong ? 0.95 : Math.max(0.12, (0.35 + 0.65 * noise(i + 1)) * (1 - Math.max(0, through) ** 4)), wrong };
      });
      player.wake();
    };
    const size = new ResizeObserver(layOut);
    size.observe(el);
    layOut();
    const theme = new MutationObserver(player.wake);
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    const stop = player.onFrame(() => {
      const style = getComputedStyle(el);
      const [said, rest, wrong] = [style.getPropertyValue("--ink"), style.getPropertyValue("--surface-5"), style.getPropertyValue("--sev-serious")];
      const head = (player.time / (player.length || 1)) * bars.length;
      ctx.clearRect(0, 0, width, height);
      bars.forEach((bar, i) => {
        // Bars near the voice jump with it.
        const lift = 1 + 0.9 * player.level * Math.exp(-((i - head) ** 2) / 14);
        const h = Math.min(height, bar.height * height * 0.62 * lift);
        ctx.fillStyle = bar.wrong ? wrong : i <= head ? said : rest;
        ctx.globalAlpha = bar.wrong && i > head ? 0.75 : 1;
        ctx.beginPath();
        ctx.roundRect(i * 4, (height - h) / 2, 2.5, h, 1.25);
        ctx.fill();
      });
      ctx.globalAlpha = 1;
      const label = `${clock(player.time)} / ${clock(player.length)}`;
      if (time.current && time.current.textContent !== label) time.current.textContent = label;
    });
    return () => {
      stop();
      size.disconnect();
      theme.disconnect();
    };
  }, [player]);
  const part = player.parts[index]!;
  return (
    <>
      <div className="listen-wave">
        <canvas ref={canvas} aria-hidden />
        <input
          type="range"
          min={0}
          // Along the wave by time, so the thumb is where the pointer is.
          max={Math.max(1, Math.round(player.length * 10))}
          value={Math.round(part.start * 10)}
          aria-label="Place in the reading"
          aria-valuetext={`${index + 1} of ${player.parts.length}: ${part.text}`}
          onKeyDown={(event) => {
            const step = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 10, PageDown: -10 }[event.key];
            if (!step) return;
            event.preventDefault();
            player.seek(index + step);
          }}
          onChange={(event) => {
            const at = Number(event.target.value) / 10;
            const next = player.parts.findIndex((each) => each.end > at);
            player.seek(next < 0 ? player.parts.length - 1 : next);
          }}
        />
      </div>
      <span className="listen-time mono" ref={time} aria-hidden />
    </>
  );
}

const Line = memo(function Line({ part, index, current, seek }: { part: Part; index: number; current: boolean; seek: (index: number) => void }) {
  return (
    <li>
      <button type="button" className="heard-line" aria-current={current} onClick={() => seek(index)}>
        {part.text}
        {part.role && <small>{part.role}</small>}
      </button>
      {part.findings.map((finding, i) => (
        <Mismatch key={i} finding={finding} />
      ))}
    </li>
  );
});

function Mismatch({ finding }: { finding: SpokenFinding }) {
  const check = spokenChecks[finding.kind];
  return (
    <div className="heard-wrong well" data-sev="SERIOUS">
      <h3>{check.title}</h3>
      <p>
        {check.fix} WCAG {check.criterion} {criterion(check.criterion)?.name}.
      </p>
      <dl>
        {finding.pressed && (
          <>
            <dt>Pressed</dt>
            <dd>{finding.pressed}</dd>
          </>
        )}
        <dt>On screen</dt>
        <dd>{finding.seen || "No visible text"}</dd>
        <dt>Heard</dt>
        <dd>{finding.heard.length ? finding.heard.join(", ") : "Nothing"}</dd>
      </dl>
    </div>
  );
}

/** Everything that was said, in step with the canvas. Takes the findings' place while listening. */
export function Transcript({ player, visitor }: { player: ReadingPlayer; visitor: boolean }) {
  const { index, ended } = usePlayer(player);
  const list = useRef<HTMLDivElement>(null);
  const { page, parts } = player;
  const placed = new Set(parts.flatMap((part) => part.findings));
  const elsewhere = page.findings.filter((finding) => !placed.has(finding));

  // Only the panel scrolls, never the page around it.
  useEffect(() => {
    const panel = list.current;
    const line = panel?.querySelector('[aria-current="true"]');
    if (!panel || !line || panel.matches(":hover") || panel.scrollHeight <= panel.clientHeight) return;
    const frame = panel.getBoundingClientRect();
    const at = line.getBoundingClientRect();
    if (at.top < frame.top + 40 || at.bottom > frame.bottom - 80)
      panel.scrollTop += at.top - frame.top - frame.height * 0.35;
  }, [index]);

  return (
    <div className="ld-scroll heard" ref={list}>
      <p>
        {page.reader} read this page aloud.{" "}
        {page.findings.length
          ? `${page.findings.length === 1 ? "One thing it said doesn’t" : `${page.findings.length} things it said don’t`} match what the page shows. Check by hand. The score isn’t affected.`
          : "What it said matched what the page shows."}
      </p>
      {elsewhere.map((finding, i) => (
        <Mismatch key={i} finding={finding} />
      ))}
      <ol lang={page.lang || undefined}>
        {parts.map((part, i) => (
          <Line key={i} part={part} index={i} current={!ended && i === index} seek={player.seek} />
        ))}
      </ol>
      {page.cutShort && <p>Beacon stopped listening before the end of the page, so the rest isn’t included.</p>}
      <Controls page={page} visitor={visitor} />
    </div>
  );
}

function Controls({ page, visitor }: { page: SpokenPage; visitor: boolean }) {
  if (!page.controls.length) return null;
  return (
    <details className="ld-details">
      <summary>
        Heard with the Tab key (
        {page.controls.length < page.controlCount ? `${page.controls.length} of ${page.controlCount}` : page.controlCount})
      </summary>
      <p>
        {page.pressed
          ? "Beacon also pressed the buttons to hear what changed. Nothing was sent or saved."
          : `Buttons weren’t pressed.${visitor ? "" : " To hear what happens when they are, turn on Test hidden states in the website’s settings."}`}
      </p>
      <ol>
        {page.controls.map((control, index) => (
          <li key={index}>{control.heard.length ? control.heard.join(", ") : `${control.name || "Unnamed control"}: nothing heard`}</li>
        ))}
      </ol>
    </details>
  );
}
