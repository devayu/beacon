import { AwsClient } from "aws4fetch";

/**
 * Screenshots in a private bucket: Cloudflare R2, or anything that speaks S3. The database keeps `r2:<name>`, which
 * opens nothing by itself. The website fetches the picture after checking who asks.
 */
export const storedCapture = /^r2:[\w-]+(?:\.[a-z]+)?$/;

function bucket() {
  const { R2_BUCKET_URL: url, R2_ACCESS_KEY_ID: accessKeyId, R2_SECRET_ACCESS_KEY: secretAccessKey } = process.env;
  if (!url || !accessKeyId || !secretAccessKey) return null;
  // It tries five more times on 5xx and 429, waiting longer each time.
  const client = new AwsClient({ accessKeyId, secretAccessKey, service: "s3", region: "auto", retries: 5 });
  return (stored: string, init?: RequestInit) => {
    if (!storedCapture.test(stored)) throw new Error("Not a stored screenshot");
    return client.fetch(`${url.replace(/\/$/, "")}/${stored.slice(3)}`, { signal: AbortSignal.timeout(30_000), ...init });
  };
}

export const captureStore = () => {
  const ask = bucket();
  if (!ask) return null;
  return {
    get: (stored: string) => ask(stored),
    async put(name: string, data: Uint8Array) {
      const stored = `r2:${name}`;
      const type = name.endsWith(".webp") ? "image/webp" : "image/png";
      const response = await ask(stored, { method: "PUT", body: new Uint8Array(data), headers: { "Content-Type": type } });
      await response.body?.cancel();
      if (!response.ok) throw new Error(`Screenshot storage answered ${response.status}`);
      return stored;
    },
    async remove(stored: string) {
      const response = await ask(stored, { method: "DELETE" });
      await response.body?.cancel();
      // Already gone is fine.
      if (!response.ok && response.status !== 404) throw new Error(`Screenshot storage answered ${response.status}`);
    },
  };
};
