// Creates what Beacon needs in Paddle and saves the values with Hush. Safe to
// run again: it finds what it made before. Only `--live` accepts a live key.
//   hush run -- node scripts/setup-paddle.mjs [--webhook https://host]
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { parseArgs } from "node:util";

const { values } = parseArgs({ options: { webhook: { type: "string" }, live: { type: "boolean" } } });
const key = process.env.PADDLE_API_KEY ?? "";
const sandbox = key.includes("_sdbx");
if (!key) throw new Error("Set PADDLE_API_KEY first.");
if (sandbox === !!values.live) throw new Error(sandbox ? "This is a sandbox key. Leave out --live." : "This is a live key. Pass --live if you mean it.");
const site = "https://beacon.offspace.studio";

async function paddle(path, body, method = body ? "POST" : "GET") {
  const response = await fetch((sandbox ? "https://sandbox-api.paddle.com" : "https://api.paddle.com") + path, {
    method,
    headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(`${method} ${path}: ${result.error?.detail} ${JSON.stringify(result.error?.errors ?? "")}`);
  return result.data;
}
// Hush reads the value from stdin, so it never shows in the process list.
const save = (name, value) => execFileSync("hush", ["set", name], { input: value, stdio: ["pipe", "ignore", "inherit"] });

const catalog = {
  PRO: { name: "Beacon Pro", description: "For one product and a small team", usd: "1900", inr: "149900" },
  TEAM: { name: "Beacon Team", description: "For teams with several websites", usd: "4900", inr: "399900" },
};
const [products, prices, tokens] = await Promise.all([
  paddle("/products?per_page=200&status=active"),
  paddle("/prices?per_page=200&status=active"),
  paddle("/client-tokens?per_page=200"),
]);
for (const [plan, { name, description, usd, inr }] of Object.entries(catalog)) {
  const product = products.find((item) => item.custom_data?.beaconPlan === plan)
    ?? await paddle("/products", { name, description, tax_category: "saas", custom_data: { beaconPlan: plan } });
  const price = prices.find((item) => item.product_id === product.id && item.custom_data?.beaconPlan === plan)
    ?? await paddle("/prices", {
      product_id: product.id,
      description: `${name}, monthly`,
      name: "Monthly",
      billing_cycle: { interval: "month", frequency: 1 },
      unit_price: { amount: usd, currency_code: "USD" },
      unit_price_overrides: [{ country_codes: ["IN"], unit_price: { amount: inr, currency_code: "INR" } }],
      quantity: { minimum: 1, maximum: 1 },
      custom_data: { beaconPlan: plan },
    });
  save("PADDLE_PRICE_" + plan, price.id);
  console.log(`${plan}: ${price.id}, ${price.unit_price.amount} ${price.unit_price.currency_code}`);
}

const token = tokens.find((item) => item.name === "Beacon checkout" && item.status === "active")
  ?? await paddle("/client-tokens", { name: "Beacon checkout", description: "Opens the checkout on /pay" });
save("PADDLE_CLIENT_TOKEN", token.token);
await paddle("/settings/checkout-url", { default_url: site + "/pay" }, "PATCH");
console.log("Checkout token saved, payment links open " + site + "/pay");

// Beacon's colours for the card form on /pay, matching app/styles/tokens.css.
const mode = ({ ink, soft, faint, field, line, raised, main, mainHover, onMain, focus, glow }) => ({
  buttons: {
    payment_method: { border_color: line },
    primary: {
      background_color: main, background_color_hover: mainHover, border_color: main, border_color_hover: mainHover,
      color: onMain, color_hover: onMain,
    },
    secondary: {
      background_color: raised, background_color_hover: line, border_color: raised, border_color_hover: line,
      color: ink, color_hover: ink,
    },
  },
  globals: { focus_border_color_active: focus, focus_box_shadow_color_active: glow },
  inputs: { background_color: field, border_color: line, checkbox: { background_color: field }, color: ink, text: { placeholder_color: faint } },
  labels: { color: soft },
  links: { color: soft, color_hover: ink },
});
const button = { border_radius: "7px", border_width: "0px", height: "44px" };
await paddle("/checkout-styles", {
  shared: {
    buttons: { primary: { ...button, font_size: "15px" }, secondary: { ...button, font_size: "14px" }, width: "100%" },
    inputs: { border_radius: "7px", border_width: "1px", checkbox: { border_radius: "3px" }, font_size: "16px", height: "44px", box_shadow: false },
    labels: { font_size: "14px", position: "top-left", visible: true },
    links: { font_size: "13px" },
    notifications: { container: { border_radius: "7px" }, text: { font_size: "13px" } },
  },
  modes: {
    dark: mode({
      ink: "#E6E7E9", soft: "#C6C9CE", faint: "#959AA2", field: "#0A0B0F", line: "#252A33", raised: "#1D2129",
      main: "#E6E7E9", mainHover: "#F4F5F6", onMain: "#0B0C10", focus: "#7EA6FF", glow: "#2A3A5C",
    }),
    light: mode({
      ink: "#141D2B", soft: "#303C4F", faint: "#505C70", field: "#EEF1F6", line: "#D6DDE7", raised: "#E9EDF3",
      main: "#172131", mainHover: "#263349", onMain: "#FFFFFF", focus: "#285BB5", glow: "#C5D4EE",
    }),
  },
}, "PATCH");
console.log("Checkout styled");

if (values.webhook) {
  const destination = new URL("/api/paddle/webhook", values.webhook).href;
  const setting = (await paddle("/notification-settings")).find((item) => item.destination === destination)
    ?? await paddle("/notification-settings", {
      description: "Beacon plans",
      type: "url",
      destination,
      subscribed_events: [
        "subscription.created", "subscription.updated", "subscription.canceled", "subscription.past_due",
        "subscription.paused", "subscription.resumed", "adjustment.created", "adjustment.updated",
      ],
    });
  save("PADDLE_WEBHOOK_SECRET", setting.endpoint_secret_key);
  console.log("Webhook sends to " + destination);
} else if (!process.env.PADDLE_WEBHOOK_SECRET) {
  save("PADDLE_WEBHOOK_SECRET", randomBytes(32).toString("hex"));
  console.log("Local webhook secret saved. Run pnpm paddle:listen to receive events here.");
}
