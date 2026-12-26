// Reads scanned pages with a real screen reader. Runs in its own container,
// since Orca needs a screen, a session bus and a newer Node: screen-reader.Dockerfile.
import { prisma } from "@beacon/db";
import { logger, reported } from "@beacon/logger";
import { closeRedisConnection } from "@beacon/redis";
import { planScan, SessionKeeper } from "../services/site-access";
import { BlockedError } from "../types";
import { BrowserManager } from "../utils/browser";
import { failureMessage, sitesFault } from "../utils/failure-message";
import { announceReader, claimReading, failReading, releaseReading, saveReading, type Claimed } from "./checks";
import { listenTo } from "./listen";
import { ScreenReader, sleep } from "./orca";

const longestPage = 5 * 60_000;
const readerStopped = "The screen reader stopped responding on this page.";

const reader = new ScreenReader();
const browsers = new BrowserManager(true);
const sessions = new SessionKeeper(browsers);
let stopping = false;
let current: Claimed | undefined;

function withLimit<T>(work: Promise<T>) {
  let timer: NodeJS.Timeout;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("The page took too long to read.")), longestPage);
  });
  return Promise.race([work, limit]).finally(() => clearTimeout(timer));
}

async function read(claim: Claimed) {
  const { url, options } = await planScan(claim.scanJobId, sessions);
  const { context, page } = await browsers.createContext(options);
  page.setDefaultTimeout(10_000);
  try {
    return await withLimit(
      listenTo(reader, context, page, {
        open: () => browsers.setupPage(page, context, url, options),
        press: !!options.scanStates,
        exclude: options.excludeSelectors,
        mask: options.maskSelectors,
        personal: !!options.storageState || !!options.maskSelectors?.length,
      }),
    );
  } finally {
    await Promise.race([browsers.closeContext(context).catch(() => undefined), sleep(10_000)]);
  }
}

async function work() {
  while (!stopping) {
    await announceReader();
    const claim = await claimReading();
    if (!claim) {
      await sleep(3000);
      continue;
    }
    current = claim;
    const started = Date.now();
    try {
      const result = await read(claim);
      await saveReading(claim, result);
      logger.info(`Read ${claim.scanJobId} in ${Date.now() - started} ms: ${result.phrases.length} phrases, ${result.findings.length} findings`);
    } catch (error) {
      if (stopping) return;
      if (sitesFault(error)) logger.warn(`Could not read ${claim.scanJobId}`, error);
      else logger.error(`Could not read ${claim.scanJobId}`, error);
      const message = error instanceof Error ? error.message : "";
      const reason = /No reply|too long to read/.test(message) ? readerStopped : failureMessage(error);
      await failReading(claim, reason, error instanceof BlockedError);
      if (!(error instanceof BlockedError)) {
        await browsers.closeBrowser();
        await reader.restart();
      }
    } finally {
      current = undefined;
    }
  }
}

async function stop(code: number) {
  if (stopping) return;
  stopping = true;
  // A page that brings the whole process down must not be tried forever.
  if (current)
    await (code ? failReading(current, readerStopped, false) : releaseReading(current)).catch(() => undefined);
  await Promise.all([reader.stop(), Promise.race([browsers.closeBrowser(), sleep(5000)])]);
  await prisma.$disconnect();
  closeRedisConnection();
  await reported();
  process.exit(code);
}

process.on("SIGTERM", () => void stop(0));
process.on("SIGINT", () => void stop(0));
process.on("unhandledRejection", (error) => {
  logger.error("Unhandled rejection", error);
  void stop(1);
});

// Anything that isn't about one page ends the process, and the host starts a clean one.
reader
  .start()
  .then(() => {
    logger.info(`${reader.name} is ready`);
    return work();
  })
  .catch((error) => {
    logger.error("The screen reader stopped", error);
    return stop(1);
  });
