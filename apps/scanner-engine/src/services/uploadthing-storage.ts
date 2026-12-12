import { logger } from "@beacon/logger";
import { UTApi } from "uploadthing/server";
import { readFile, unlink } from "node:fs/promises";
import { config } from "../config";

export interface FileScreenshotUpload {
  fileName: string;
  filePath: string;
  type: "original" | "violations";
}

export interface BufferScreenshotUpload {
  fileName: string;
  buffer: Buffer;
  type: "original" | "violations";
}

export class UploadThingStorageService {
  private utapi: UTApi;

  constructor() {
    if (!config.storage.uploadthingSecret) {
      throw new Error("UPLOADTHING_TOKEN must be provided");
    }

    this.utapi = new UTApi();
  }

  /**
   * Upload a single file from disk to UploadThing and return the public URL.
   */
  async uploadScreenshot(filePath: string, fileName: string): Promise<string> {
    const fileBuffer = await readFile(filePath);
    const urls = await this.uploadScreenshotBuffers([
      { buffer: fileBuffer, fileName, type: "original" },
    ]);

    if (!urls.original) {
      throw new Error("Failed to get public URL for uploaded screenshot");
    }

    await unlink(filePath).catch((cleanupError) => {
      logger.warn(`Failed to cleanup local file: ${filePath}`, cleanupError);
    });

    return urls.original;
  }

  /**
   * Upload multiple screenshots from in-memory buffers in a single batched
   * UploadThing request (zero disk I/O, single HTTP round-trip).
   */
  async uploadScreenshotBuffers(
    screenshots: BufferScreenshotUpload[]
  ): Promise<{ original?: string; violations?: string }> {
    if (screenshots.length === 0) return {};

    const files = screenshots.map(
      (s) =>
        new File([new Uint8Array(s.buffer)], s.fileName, {
          type: "image/png",
        })
    );

    logger.info(
      `Uploading ${files.length} screenshot(s) to UploadThing in a single batch`
    );

    const responses = await this.utapi.uploadFiles(files);
    const results: { original?: string; violations?: string } = {};

    responses.forEach((res, idx) => {
      const target = screenshots[idx];
      if (!target) return;

      if (!res || res.error) {
        logger.error(
          `Failed to upload ${target.type} screenshot:`,
          res?.error?.message || "Upload failed"
        );
        return;
      }

      if (res.data?.ufsUrl) {
        results[target.type] = res.data.ufsUrl;
      }
    });

    return results;
  }

  /**
   * Upload multiple screenshots from disk in a single batched UploadThing request
   * using non-blocking async file I/O.
   */
  async uploadScreenshots(
    screenshots: FileScreenshotUpload[]
  ): Promise<{ original?: string; violations?: string }> {
    if (screenshots.length === 0) return {};

    const buffers = await Promise.all(
      screenshots.map(async (s) => ({
        fileName: s.fileName,
        type: s.type,
        buffer: await readFile(s.filePath),
      }))
    );

    const results = await this.uploadScreenshotBuffers(buffers);

    await Promise.all(
      screenshots.map(async (s) => {
        if (results[s.type]) {
          await unlink(s.filePath).catch((cleanupError) => {
            logger.warn(
              `Failed to cleanup local file: ${s.filePath}`,
              cleanupError
            );
          });
        }
      })
    );

    return results;
  }

  async deleteScreenshots(fileUrls: string[]): Promise<void> {
    try {
      const fileKeys = fileUrls
        .map((url) => url.split("/").pop())
        .filter((key): key is string => Boolean(key));

      if (fileKeys.length > 0) {
        await this.utapi.deleteFiles(fileKeys);
        logger.info(`Screenshots deleted: ${fileKeys.join(", ")}`);
      }
    } catch (error) {
      logger.warn("Error deleting screenshots:", error);
    }
  }
}

let uploadThingStorageInstance: UploadThingStorageService | null = null;

export function getUploadThingStorage(): UploadThingStorageService {
  if (!uploadThingStorageInstance) {
    uploadThingStorageInstance = new UploadThingStorageService();
  }
  return uploadThingStorageInstance;
}
