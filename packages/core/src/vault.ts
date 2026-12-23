import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

// AES-256-GCM with a key that never touches the database. Each value is bound
// to where it belongs, so a ciphertext copied to another row won't open.
function key() {
  const secret = process.env.BEACON_VAULT_KEY;
  if (secret && secret.length >= 32) return createHash("sha256").update(secret).digest();
  if (process.env.NODE_ENV === "production") return null;
  // Local stack only: web and workers already share this address.
  return createHash("sha256").update("beacon-local-vault:" + process.env.DATABASE_URL).digest();
}

export const vaultReady = () => key() !== null;

export function seal(value: string, scope: string) {
  const secret = key();
  if (!secret) throw new Error("Set BEACON_VAULT_KEY before storing credentials.");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", secret, iv);
  cipher.setAAD(Buffer.from(scope));
  const body = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), body.toString("base64url")].join(".");
}

export function open(sealed: string, scope: string) {
  const secret = key();
  if (!secret) throw new Error("BEACON_VAULT_KEY is missing.");
  const [version, iv, tag, body] = sealed.split(".");
  if (version !== "v1" || !iv || !tag || body === undefined) throw new Error("Unreadable credential");
  const decipher = createDecipheriv("aes-256-gcm", secret, Buffer.from(iv, "base64url"));
  decipher.setAAD(Buffer.from(scope));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(body, "base64url")), decipher.final()]).toString("utf8");
}

/** Where each kind of secret belongs. Web seals with these and the scanner opens. */
export const scopes = {
  headers: (environmentId: string) => `environment:${environmentId}:headers`,
  variables: (environmentId: string) => `environment:${environmentId}:variables`,
  credentials: (profileId: string) => `profile:${profileId}:credentials`,
  session: (profileId: string) => `profile:${profileId}:session`,
  integration: (integrationId: string) => `integration:${integrationId}`,
  share: (reportId: string) => `report:${reportId}:share`,
};

/** For links and API keys: only the hash is stored. */
export function newToken(prefix: string) {
  const token = prefix + randomBytes(24).toString("base64url");
  return { token, hash: hashToken(token) };
}
export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export const signPayload = (secret: string, timestamp: string, body: string) =>
  createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex");
export function sameText(a: string, b: string) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

const generated = /\d{3,}|[a-f0-9]{8,}|:r[\w]+:|«\w+»/i;
/** Names an element by what people write by hand, never by its position:
 * removing one button would otherwise rename every button after it. */
function elementIdentity(html: string) {
  const open = /^<[^>]*>/.exec(html)?.[0] ?? "";
  const tag = /^<([a-z][\w-]*)/i.exec(open)?.[1]?.toLowerCase() ?? "";
  const attribute = (name: string) => {
    const value = new RegExp(`\\s${name}="([^"]*)"`, "i").exec(open)?.[1];
    return value && !generated.test(value) ? [`${name}=${value}`] : [];
  };
  const named = ["id", "name", "data-testid", "href", "src", "for", "aria-label"].flatMap(attribute);
  if (named.length) return [tag, ...named].join("\n");
  const text = html.slice(open.length).replace(/<[^>]*>/g, " ").replace(/\d+/g, "#").replace(/\s+/g, " ").trim();
  return [tag, ...["type", "role"].flatMap(attribute), text.slice(0, 80)].join("\n");
}

/** Names every element a rule failed on, so two scans can be compared.
 * Elements that look the same are told apart by counting them. */
export function elementSignatures(ruleId: string, nodes: { html?: string }[]) {
  const seen = new Map<string, number>();
  return nodes.map(({ html }) => {
    const identity = elementIdentity(html ?? "");
    const count = (seen.get(identity) ?? 0) + 1;
    seen.set(identity, count);
    return createHash("sha256").update([ruleId, identity, count].join("\n")).digest("hex").slice(0, 20);
  });
}

/** One issue is one rule on one page or journey step, seen one way. */
export const issueFingerprint = (scope: string, variant: string, ruleId: string) =>
  createHash("sha256").update([scope, variant, ruleId].join("\n")).digest("hex").slice(0, 32);
