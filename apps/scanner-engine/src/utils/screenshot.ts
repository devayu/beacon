import { Page } from "playwright";
import { mkdir, writeFile } from "node:fs/promises";
import * as path from "node:path";
import { v4 as uuidv4 } from "uuid";
import { logger } from "@beacon/logger";
import {
  AccessibilityViolation,
  ElementBox,
  ScreenshotAsset,
} from "../types";

export interface ScreenshotPaths {
  original?: ScreenshotAsset;
  violations?: ScreenshotAsset;
}

interface OverlayBox {
  id: string;
  severity: "violation" | "possible";
  box: ElementBox;
}

export class ScreenshotManager {
  async takeScreenshots(
    page: Page,
    _jobId: string,
    outputDir: string,
    violations: AccessibilityViolation[],
    possibleViolations: AccessibilityViolation[],
    highlightViolations: boolean,
    inMemory = false
  ): Promise<ScreenshotPaths> {
    const screenshotDir = path.join(outputDir, "screenshots");
    if (!inMemory) {
      await mkdir(screenshotDir, { recursive: true });
    }

    const screenshotPaths: ScreenshotPaths = {};
    // Pure UUID guarantees filenames always match /^[a-f0-9-]+(?:_violations)?\.png$/
    const imageId = uuidv4();
    const originalName = `${imageId}.png`;

    const originalBuffer = await page.screenshot({
      fullPage: true,
      animations: "disabled",
    });

    if (inMemory) {
      screenshotPaths.original = {
        name: originalName,
        buffer: originalBuffer,
      };
    } else {
      const screenshotPath = path.join(screenshotDir, originalName);
      await writeFile(screenshotPath, originalBuffer);
      logger.debug(`Screenshot saved: ${screenshotPath}`);
      screenshotPaths.original = {
        path: screenshotPath,
        name: originalName,
      };
    }

    if (
      highlightViolations &&
      (violations.length > 0 || possibleViolations.length > 0)
    ) {
      await this.renderHighlightOverlay(page, violations, possibleViolations);

      const highlightedName = `${imageId}_violations.png`;
      const highlightedBuffer = await page.screenshot({
        fullPage: true,
        animations: "disabled",
      });

      if (inMemory) {
        screenshotPaths.violations = {
          name: highlightedName,
          buffer: highlightedBuffer,
        };
      } else {
        const highlightedPath = path.join(screenshotDir, highlightedName);
        await writeFile(highlightedPath, highlightedBuffer);
        logger.debug(`Violations screenshot saved: ${highlightedPath}`);
        screenshotPaths.violations = {
          path: highlightedPath,
          name: highlightedName,
        };
      }
    }

    return screenshotPaths;
  }

  /**
   * Renders highlights in a non-invasive fixed-coordinate overlay container
   * using already-measured element boxes. Works on void elements (<img>, <input>),
   * Shadow DOM/iframe elements, and never mutates page layout or position:fixed elements.
   */
  private async renderHighlightOverlay(
    page: Page,
    violations: AccessibilityViolation[],
    possibleViolations: AccessibilityViolation[] = []
  ): Promise<void> {
    const overlayItems: OverlayBox[] = [];

    for (const violation of possibleViolations) {
      for (const node of violation.nodes) {
        if (node.box) {
          overlayItems.push({
            id: violation.id,
            severity: "possible",
            box: node.box,
          });
        }
      }
    }

    for (const violation of violations) {
      for (const node of violation.nodes) {
        if (node.box) {
          overlayItems.push({
            id: violation.id,
            severity: "violation",
            box: node.box,
          });
        }
      }
    }

    if (overlayItems.length === 0) return;

    await page.evaluate((items: OverlayBox[]) => {
      const existing = document.getElementById("beacon-a11y-overlay");
      if (existing) existing.remove();

      const doc = document.documentElement;
      const pw = Math.max(doc.scrollWidth, document.body?.scrollWidth ?? 0);
      const ph = Math.max(doc.scrollHeight, document.body?.scrollHeight ?? 0);

      const overlay = document.createElement("div");
      overlay.id = "beacon-a11y-overlay";
      overlay.setAttribute("aria-hidden", "true");
      Object.assign(overlay.style, {
        position: "absolute",
        top: "0",
        left: "0",
        width: `${pw}px`,
        height: `${ph}px`,
        pointerEvents: "none",
        zIndex: "2147483647",
        overflow: "visible",
      });

      // Track label slots by rounded coordinate key so multiple violations
      // on the same element stack vertically instead of overlapping.
      const labelOffsetCount = new Map<string, number>();

      for (const item of items) {
        const { x, y, w, h } = item.box;
        const isViolation = item.severity === "violation";
        const color = isViolation ? "#ef4444" : "#f59e0b";
        const tint = isViolation
          ? "rgba(239, 68, 68, 0.12)"
          : "rgba(245, 158, 11, 0.12)";

        const rect = document.createElement("div");
        Object.assign(rect.style, {
          position: "absolute",
          left: `${x}px`,
          top: `${y}px`,
          width: `${Math.max(w, 4)}px`,
          height: `${Math.max(h, 4)}px`,
          outline: `3px solid ${color}`,
          outlineOffset: "2px",
          backgroundColor: tint,
          boxSizing: "border-box",
          borderRadius: "2px",
        });
        overlay.appendChild(rect);

        const slotKey = `${Math.round(x / 8)}:${Math.round(y / 8)}`;
        const stackIdx = labelOffsetCount.get(slotKey) ?? 0;
        labelOffsetCount.set(slotKey, stackIdx + 1);

        const labelTop = Math.max(2, y - 24 - stackIdx * 22);
        const label = document.createElement("div");
        label.textContent = item.id;
        Object.assign(label.style, {
          position: "absolute",
          left: `${Math.max(2, Math.min(x, pw - 160))}px`,
          top: `${labelTop}px`,
          background: color,
          color: "#ffffff",
          padding: "2px 7px",
          fontSize: "11px",
          lineHeight: "16px",
          fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
          fontWeight: "700",
          borderRadius: "4px",
          whiteSpace: "nowrap",
          boxShadow: "0 2px 6px rgba(0, 0, 0, 0.35)",
          border: "1.5px solid #ffffff",
        });
        overlay.appendChild(label);
      }

      document.body.appendChild(overlay);
    }, overlayItems);
  }
}
