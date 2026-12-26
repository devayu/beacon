"use client";

import { useEffect, useRef, type RefObject } from "react";
import type { SpokenBox } from "@beacon/core";
import type { ReadingPlayer } from "@/lib/listening";

// Always drawn over a capture, never over the app, so both themes share these.
const night = "6, 7, 9";
const light = "255, 255, 255";
const warning = "255, 154, 69";
const darkness = 0.84;

type Spot = { x: number; y: number; w: number; h: number };
const ease = (t: number) => 1 - (1 - Math.min(1, Math.max(0, t))) ** 3;

/** The page goes dark, and the voice lights each thing as it's said. What is
 * still dark at the end was never read out. */
export function ListenLight({ player, view, still }: { player: ReadingPlayer; view: RefObject<HTMLDivElement | null>; still: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const el = canvas.current;
    const shot = el?.parentElement;
    const viewport = view.current;
    const ctx = el?.getContext("2d");
    if (!el || !shot || !viewport || !ctx) return;

    const { parts, page } = player;
    let intro = still ? 1 : 0;
    let spot: Spot | null = null;
    let tail: { x: number; y: number } | null = null;
    let following = true;
    let index = -1;
    let ended = false;
    let ripple = 0;

    const letGo = () => void (following = false);
    const follow = () => {
      following = true;
      player.wake();
    };

    const draw = ({ now, dt }: { now: number; dt: number }) => {
      const state = player.get();
      if (state.index !== index || state.ended !== ended) {
        index = state.index;
        ended = state.ended;
        following = true;
        ripple = now;
      }
      const width = shot.clientWidth;
      const height = shot.clientHeight;
      const seen = viewport.clientHeight;
      const scale = width / page.size.w;
      // Only what is near the window is drawn. It rides along with the page,
      // so scrolling never has to wait for a new frame.
      const tall = Math.min(height, seen * 2);
      const top = Math.max(0, Math.min(height - tall, viewport.scrollTop - shot.offsetTop - (tall - seen) / 2));
      const dpr = Math.min(window.devicePixelRatio || 1, 2, 2400 / width);
      if (el.width !== Math.round(width * dpr) || el.height !== Math.round(tall * dpr)) {
        el.width = Math.round(width * dpr);
        el.height = Math.round(tall * dpr);
        el.style.height = tall + "px";
      }
      el.style.top = top + "px";
      ctx.setTransform(dpr, 0, 0, dpr, 0, -top * dpr);
      ctx.clearRect(0, top, width, tall);

      const place = ([x, y, w, h]: SpokenBox, pad: number): Spot => ({
        x: x * scale - pad, y: y * scale - pad, w: w * scale + pad * 2, h: h * scale + pad * 2,
      });
      // On a phone the page is tiny, so the light around a line is too.
      const fine = Math.min(1, scale * 1.7);
      const near = (s: Spot) => s.y < top + tall + 200 && s.y + s.h > top - 200;
      const path = (s: Spot, grow = 0, radius = 7) => {
        ctx.beginPath();
        ctx.roundRect(s.x - grow, s.y - grow, s.w + grow * 2, s.h + grow * 2, radius + grow);
      };

      intro = Math.min(1, intro + dt / 0.55);
      ctx.fillStyle = `rgba(${night}, ${darkness * ease(intro)})`;
      ctx.fillRect(0, top, width, tall);

      const part = parts[index];
      const box = part?.box;
      const target = box && !ended ? place(box, 5 * fine) : null;
      let moving = intro < 1;
      if (target) {
        // Catches up quickly, and never overshoots: there's text to read here.
        const pull = still || !spot ? 1 : 1 - Math.exp(-dt * 13);
        const from: Spot = spot ?? target;
        spot = {
          x: from.x + (target.x - from.x) * pull, y: from.y + (target.y - from.y) * pull,
          w: from.w + (target.w - from.w) * pull, h: from.h + (target.h - from.h) * pull,
        };
        moving ||= Math.abs(target.x - spot.x) + Math.abs(target.y - spot.y) + Math.abs(target.w - spot.w) > 0.5;
      }

      ctx.globalCompositeOperation = "destination-out";
      for (let i = 0; i <= index; i++) {
        const heard = parts[i]!;
        const age = still || i < index ? 1 : ease((player.time - heard.start) / 0.45);
        for (const [n, b] of [...(heard.box ? [heard.box] : []), ...heard.also].entries()) {
          const s = place(b, 4 * fine);
          if (!near(s)) continue;
          // Fields nobody asked about get half the light.
          const strength = (n && heard.also.includes(b) ? 0.45 : 0.9) * age;
          // Many thin steps make a soft edge without a blur.
          ctx.fillStyle = `rgba(0, 0, 0, ${strength * 0.075})`;
          for (let grow = 14; grow > 0; grow -= 1.4) {
            path(s, grow * fine);
            ctx.fill();
          }
          ctx.fillStyle = `rgba(0, 0, 0, ${strength})`;
          path(s);
          ctx.fill();
        }
      }

      const level = player.level;
      if (spot && target) {
        // The voice throws a little light around itself.
        const cx = spot.x + spot.w / 2;
        const cy = spot.y + spot.h / 2;
        const reach = Math.min(width * 0.3, Math.max(120, Math.min(420, spot.w / 2 + 110))) * (1 + (still ? 0 : level * 0.08));
        ctx.save();
        ctx.translate(cx, cy);
        ctx.scale(1, Math.min(1, (spot.h / 2 + 90) / reach));
        const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, reach);
        glow.addColorStop(0, `rgba(0, 0, 0, ${0.3 + (still ? 0 : level * 0.14)})`);
        glow.addColorStop(0.5, "rgba(0, 0, 0, 0.13)");
        glow.addColorStop(0.8, "rgba(0, 0, 0, 0.03)");
        glow.addColorStop(1, "rgba(0, 0, 0, 0)");
        ctx.fillStyle = glow;
        ctx.fillRect(-reach, -reach, reach * 2, reach * 2);
        ctx.restore();
        ctx.fillStyle = "rgba(0, 0, 0, 1)";
        path(spot);
        ctx.fill();
      }
      ctx.globalCompositeOperation = "source-over";

      // Mismatches stay marked, so they can be found again at the end.
      for (let i = 0; i <= index; i++) {
        const heard = parts[i]!;
        if (!heard.findings.length || !heard.box || (i === index && !ended)) continue;
        const s = place(heard.box, 5 * fine);
        if (!near(s)) continue;
        ctx.strokeStyle = `rgba(${warning}, 0.9)`;
        ctx.lineWidth = 2;
        path(s, 1);
        ctx.stroke();
      }

      if (spot && target && part) {
        const wrong = part.findings.length > 0;
        const colour = wrong ? warning : light;
        const cx = spot.x + spot.w / 2;
        const cy = spot.y + spot.h / 2;
        if (!still) {
          tail ??= { x: cx, y: cy };
          const pull = 1 - Math.exp(-dt * 6);
          tail.x += (cx - tail.x) * pull;
          tail.y += (cy - tail.y) * pull;
          const far = Math.hypot(cx - tail.x, cy - tail.y);
          if (far > 6) {
            const streak = ctx.createLinearGradient(tail.x, tail.y, cx, cy);
            streak.addColorStop(0, `rgba(${light}, 0)`);
            streak.addColorStop(1, `rgba(${light}, ${Math.min(0.5, far / 160)})`);
            ctx.strokeStyle = streak;
            ctx.lineWidth = 2.5;
            ctx.lineCap = "round";
            ctx.beginPath();
            ctx.moveTo(tail.x, tail.y);
            ctx.lineTo(cx, cy);
            ctx.stroke();
            moving = true;
          }
          // Sound leaves in rings while something is being said.
          for (let i = 0; i < 3; i++) {
            const phase = ((now - ripple) * 0.85 + i / 3) % 1;
            if (now - ripple < i / 3 / 0.85 || !state.playing) continue;
            ctx.strokeStyle = `rgba(${colour}, ${0.42 * (1 - phase) ** 1.6 * Math.max(level, wrong ? 0.8 : 0)})`;
            ctx.lineWidth = 1.5;
            path(spot, 3 + ease(phase) * 30 * fine);
            ctx.stroke();
          }
        }
        ctx.strokeStyle = `rgba(${colour}, 0.95)`;
        ctx.lineWidth = 2;
        path(spot, 1);
        ctx.stroke();
      }

      // The camera: keep what is being said a little above the middle, clear of the player.
      if (following && (target || ended)) {
        const wantTop = target ? shot.offsetTop + target.y + target.h / 2 - seen * 0.38 : 0;
        // Sideways only when it has to: swaying from word to word is tiring to watch.
        const side = target ? shot.offsetLeft + target.x : 0;
        const inView = !target || (side >= viewport.scrollLeft + 16 && side + target.w <= viewport.scrollLeft + viewport.clientWidth - 16);
        const wantLeft = target && !inView ? side + target.w / 2 - viewport.clientWidth / 2 : viewport.scrollLeft;
        const goTop = Math.max(0, Math.min(viewport.scrollHeight - seen, wantTop));
        const goLeft = Math.max(0, Math.min(viewport.scrollWidth - viewport.clientWidth, wantLeft));
        const dy = goTop - viewport.scrollTop;
        const dx = goLeft - viewport.scrollLeft;
        if (Math.abs(dy) > 1.5 || Math.abs(dx) > 1.5) {
          const pull = still ? 1 : 1 - Math.exp(-dt * (ended ? 2.6 : 5));
          // Browsers round scroll positions, so a tiny step would never land.
          const step = (d: number) => (Math.abs(d * pull) < 1 ? Math.sign(d) * Math.min(1, Math.abs(d)) : d * pull);
          viewport.scrollTo({ top: viewport.scrollTop + step(dy), left: viewport.scrollLeft + step(dx), behavior: "instant" });
          moving = true;
        }
      }
      return moving;
    };

    const stopDrawing = player.onFrame(draw);
    const size = new ResizeObserver(follow);
    size.observe(shot);
    size.observe(viewport);
    viewport.addEventListener("scroll", player.wake, { passive: true });
    // Looking around by hand wins until the reader is moved again.
    viewport.addEventListener("wheel", letGo, { passive: true });
    viewport.addEventListener("touchmove", letGo, { passive: true });
    viewport.addEventListener("keydown", letGo);
    return () => {
      stopDrawing();
      size.disconnect();
      viewport.removeEventListener("scroll", player.wake);
      viewport.removeEventListener("wheel", letGo);
      viewport.removeEventListener("touchmove", letGo);
      viewport.removeEventListener("keydown", letGo);
    };
  }, [player, view, still]);

  return (
    <canvas
      ref={canvas}
      className="listen-light"
      aria-hidden
      // A shortcut for the pointer. The transcript does the same for everyone.
      onClick={(event) => {
        const shot = event.currentTarget.parentElement!;
        const frame = shot.getBoundingClientRect();
        const scale = shot.clientWidth / player.page.size.w;
        const x = (event.clientX - frame.left) / scale;
        const y = (event.clientY - frame.top) / scale;
        const hits = player.parts
          .map((part, i) => ({ i, box: part.box }))
          .filter(({ box }) => box && x > box[0] - 6 && x < box[0] + box[2] + 6 && y > box[1] - 6 && y < box[1] + box[3] + 6)
          .sort((a, b) => a.box![2] * a.box![3] - b.box![2] * b.box![3]);
        if (hits[0]) player.seek(hits[0].i);
      }}
    />
  );
}
