import type { Locator, Page } from "playwright";
import { fillTemplate, type Step } from "@beacon/core";
import { prisma } from "@beacon/db";
import { logger } from "@beacon/logger";
import { createFrame } from "../utils/capture-images";
import { stepElement } from "./run-steps";

/** Takes the pictures people watch a journey through. A picture that can't be
 * taken is skipped: it must never fail the journey. */
export class JourneyFrames {
  private hidden: Locator[];

  constructor(
    private page: Page,
    private runId: string,
    maskSelectors: string[] = [],
  ) {
    this.hidden = ['input[type="password"]', ...maskSelectors].map((selector) =>
      page.locator(selector),
    );
  }

  /** Covers what a step types, in its field and wherever the site repeats it. */
  hide(step: Extract<Step, { action: "fill" }>, variables: Record<string, string>) {
    this.hidden.push(stepElement(this.page, step)!);
    try {
      const typed = fillTemplate(step.value, variables).trim();
      if (typed.length > 2) this.hidden.push(this.page.getByText(typed));
    } catch {
      // The step itself reports the missing variable.
    }
  }

  async take(position: number, element?: Locator, before = false) {
    try {
      if (before) await element?.scrollIntoViewIfNeeded({ timeout: 2000 });
      // Menus and page changes need a moment before they look like themselves.
      else await this.page.waitForTimeout(250);
      const box =
        element && (await element.count())
          ? await element.boundingBox({ timeout: 1000 }).catch(() => null)
          : null;
      const image = await createFrame(
        await this.page.screenshot({
          type: "jpeg",
          quality: 85,
          scale: "css",
          mask: this.hidden,
          maskColor: "#8b9099",
          timeout: 5000,
        }),
      );
      const { width, height } = this.page.viewportSize()!;
      const data = {
        width,
        height,
        image: new Uint8Array(image),
        box: box
          ? { x: box.x, y: box.y, w: box.width, h: box.height }
          : undefined,
      };
      await prisma.journeyFrame.create({
        data: { runId: this.runId, position, before, ...data },
      });
    } catch (error) {
      logger.warn("Could not take a journey frame", error);
    }
  }
}
