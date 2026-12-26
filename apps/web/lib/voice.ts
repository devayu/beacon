import "server-only";
import { createHash } from "node:crypto";
import { voiceClips, voiceScript, voiceTimings, type SpokenPage, type VoiceTiming } from "@beacon/core";
import { prisma, type Prisma } from "@beacon/db";
import { logger } from "@beacon/logger";
import { getParts, type HumanVoice } from "./listening";

const ids: Record<HumanVoice, string> = { george: "JBFqnCBsd6RMkjVDRZzb", sarah: "EXAVITQu4vr4xnSDxMaL" };
const model = "eleven_flash_v2_5";
const key = process.env.ELEVENLABS_API_KEY;
const limit = Number.parseInt(process.env.VOICE_DAILY_CHARACTERS ?? "", 10);
// Keeps the bill predictable, whatever people play.
const perDay = Number.isFinite(limit) ? limit : 50_000;
const day = 86_400_000;

/** What decides whether a scan's text may leave Beacon. */
export const voiceSelect = {
  profileId: true, environmentId: true, run: { select: { baseUrl: true } },
} satisfies Prisma.ScanJobSelect;
type Source = { profileId: string | null; environmentId: string | null; run: { baseUrl: string | null } | null };

/** Only pages anyone can open are sent to the voice provider. */
export const humanVoice = (scan: Source): "ready" | "private" | "off" =>
  !key ? "off" : scan.profileId || scan.environmentId || scan.run?.baseUrl ? "private" : "ready";

export type Clip = { audio: Uint8Array; times: VoiceTiming[] };

/** One clip of a reading, saved or newly made. Null when there is no such clip. */
export async function getClip(page: SpokenPage, index: number, name: HumanVoice): Promise<Clip | "unavailable" | null> {
  const parts = getParts(page);
  const starts = voiceClips(parts);
  if (!(index in starts)) return null;
  const script = voiceScript(parts.slice(starts[index], starts[index + 1]));
  const voice = ids[name];
  const hash = createHash("sha256").update(JSON.stringify([voice, model, script.text])).digest("hex");

  const saved = await prisma.voiceClip.findUnique({ where: { hash } });
  if (saved) {
    if (Date.now() - saved.usedAt.getTime() > day)
      await prisma.voiceClip.updateMany({ where: { hash }, data: { usedAt: new Date() } });
    return { audio: saved.audio, times: saved.times as VoiceTiming[] };
  }

  // Two people pressing play together share one request.
  let made = making.get(hash);
  if (!made) {
    made = make(hash, voice, script).finally(() => making.delete(hash));
    making.set(hash, made);
  }
  return made;
}

const making = new Map<string, Promise<Clip | "unavailable">>();
async function make(hash: string, voice: string, script: ReturnType<typeof voiceScript>): Promise<Clip | "unavailable"> {
  const { _sum } = await prisma.voiceClip.aggregate({
    where: { createdAt: { gt: new Date(Date.now() - day) } },
    _sum: { characters: true },
  });
  if ((_sum.characters ?? 0) + script.length > perDay) {
    console.warn("[voice] Today's characters are used up");
    return "unavailable";
  }
  const made = await speak(voice, script.text);
  if (!made) return "unavailable";
  const audio = Buffer.from(made.audio_base64, "base64");
  const times = voiceTimings(
    script,
    made.alignment?.character_start_times_seconds ?? [],
    // At 64 kbps, 8,000 bytes last a second.
    made.alignment?.character_end_times_seconds ?? [audio.length / 8000],
  );
  await prisma.voiceClip.createMany({ data: { hash, audio, times, characters: script.length }, skipDuplicates: true });
  return { audio, times };
}

type Speech = {
  audio_base64: string;
  alignment?: { character_start_times_seconds: number[]; character_end_times_seconds: number[] } | null;
};
async function speak(voice: string, text: string): Promise<Speech | null> {
  for (let attempt = 0; ; attempt++) {
    try {
      const response = await fetch(
        `https://api.elevenlabs.io/v1/text-to-speech/${voice}/with-timestamps?output_format=mp3_44100_64`,
        {
          method: "POST",
          headers: { "xi-api-key": key!, "Content-Type": "application/json" },
          // Without this, prices, dates and phone numbers come out garbled.
          body: JSON.stringify({ text, model_id: model, apply_text_normalization: "on" }),
          cache: "no-store",
          signal: AbortSignal.timeout(20_000),
        },
      );
      if (response.ok) return await response.json();
      // Small plans only allow a few at a time.
      if (response.status === 429 && attempt < 5) {
        await new Promise((resolve) => setTimeout(resolve, 800 + 600 * attempt * Math.random()));
        continue;
      }
      logger.error("[voice] ElevenLabs refused", new Error(`ElevenLabs answered ${response.status}`), (await response.text()).slice(0, 300));
    } catch (error) {
      logger.error("[voice] ElevenLabs couldn't be reached", error);
    }
    return null;
  }
}
