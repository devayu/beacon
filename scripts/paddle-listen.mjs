// Paddle can't reach a local app, so this reads new sandbox events and delivers
// them the way Paddle would, signed with the local secret. Stop with Ctrl+C.
import { createHmac } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";

const { PADDLE_API_KEY: key = "", PADDLE_WEBHOOK_SECRET: secret = "" } = process.env;
if (!key.includes("_sdbx") || !secret) throw new Error("Needs a sandbox PADDLE_API_KEY and PADDLE_WEBHOOK_SECRET.");
const target = "http://127.0.0.1:3001/api/paddle/webhook";
const types = /^(subscription|adjustment)\./;
const seen = new Set();
const from = new Date(Date.now() - 60_000).toISOString();

console.log("Passing Paddle sandbox events to " + target);
for (;;) {
  try {
    const response = await fetch(`https://sandbox-api.paddle.com/events?per_page=200&order_by=id[DESC]&from=${from}`, {
      headers: { Authorization: "Bearer " + key }, signal: AbortSignal.timeout(15_000),
    });
    const { data, error } = await response.json();
    if (error) throw new Error(error.detail);
    for (const event of data.reverse()) {
      if (!types.test(event.event_type) || seen.has(event.event_id)) continue;
      const body = JSON.stringify(event);
      const ts = Math.floor(Date.now() / 1000);
      const h1 = createHmac("sha256", secret).update(`${ts}:${body}`).digest("hex");
      const sent = await fetch(target, {
        method: "POST", body, headers: { "Content-Type": "application/json", "Paddle-Signature": `ts=${ts};h1=${h1}` },
      });
      console.log(sent.status, event.event_type, event.data.id);
      // Anything else is tried again on the next pass, as Paddle would.
      if (sent.ok) seen.add(event.event_id);
    }
  } catch (error) {
    console.error(error.message);
  }
  await wait(3000);
}
