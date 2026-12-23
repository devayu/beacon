import "server-only";

const secret = process.env.TURNSTILE_SECRET_KEY;
const site = process.env.TURNSTILE_SITE_KEY;

/** Set only when both keys are, so a half-configured check can't lock people out. */
export const turnstileKey = secret && site ? site : undefined;

export async function passedTurnstile(token: unknown) {
  if (!turnstileKey) return true;
  if (typeof token !== "string" || !token || token.length > 2048) return false;
  try {
    const response = await fetch(
      "https://challenges.cloudflare.com/turnstile/v0/siteverify",
      {
        method: "POST",
        body: new URLSearchParams({ secret: secret!, response: token }),
        cache: "no-store",
        signal: AbortSignal.timeout(5000),
      },
    );
    const result = (await response.json()) as { success?: boolean };
    return result.success === true;
  } catch {
    return false;
  }
}
