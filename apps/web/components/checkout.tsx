"use client";

import { useEffect, useRef, useState } from "react";
import { useTheme } from "next-themes";
import styles from "@/app/pay/pay.module.css";
import { Button } from "@/components/ui/button";

type PaddleEvent = { name?: string; data?: Order };
type Settings = Record<string, unknown>;
type PaddleJs = {
  Environment: { set(name: "sandbox"): void };
  Initialize(setup: {
    token: string;
    checkout: { settings: Settings };
    eventCallback(event: PaddleEvent): void;
  }): void;
  Checkout: { open(checkout: { transactionId: string; settings: Settings }): void; close(): void };
};
declare global {
  interface Window { Paddle?: PaddleJs }
}

// Paddle loads and starts once per page load, but this page can be visited many times.
let loading: Promise<PaddleJs> | null = null;
let initialized = false;
let listener: ((event: PaddleEvent) => void) | null = null;
const frameTarget = "paddle-checkout";

function loadPaddle() {
  loading ??= new Promise<PaddleJs>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://cdn.paddle.com/paddle/v2/paddle.js";
    script.onload = () => (window.Paddle ? resolve(window.Paddle) : reject(new Error("Paddle is missing")));
    script.onerror = reject;
    document.head.append(script);
  }).catch((error) => {
    loading = null;
    throw error;
  });
  return loading;
}

type Totals = { subtotal: number; tax: number; total: number };
type Order = {
  currency_code: string;
  items: { product: { name: string }; billing_cycle?: { interval: string; frequency: number } | null }[];
  totals: Totals;
  recurring_totals?: Totals | null;
};

export function Checkout({ token, sandbox, transaction }: { token: string; sandbox: boolean; transaction: string }) {
  const [state, setState] = useState<"opening" | "open" | "paid" | "failed">("opening");
  const [order, setOrder] = useState<Order | null>(null);
  const { resolvedTheme } = useTheme();
  const frame = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!resolvedTheme) return;
    let left = false;
    let opened: PaddleJs | null = null;
    const box = frame.current;
    const giveUp = () => { if (!left) setState((now) => (now === "opening" ? "failed" : now)); };
    const timer = setTimeout(giveUp, 15_000);
    loadPaddle().then((Paddle) => {
      if (left) return;
      listener = ({ name, data }) => {
        if (data?.items && data.totals) setOrder(data);
        if (name === "checkout.loaded") setState("open");
        else if (name === "checkout.completed") setState("paid");
        else if (name === "checkout.error") giveUp();
      };
      opened = Paddle;
      const settings = {
        displayMode: "inline",
        variant: "one-page",
        frameTarget,
        frameInitialHeight: "450",
        frameStyle: "width: 100%; min-width: 286px; background-color: transparent; border: none;",
        theme: resolvedTheme === "light" ? "light" : "dark",
        allowLogout: false,
        showAddDiscounts: false,
        successUrl: location.origin + "/billing?done=1",
      };
      if (initialized) return Paddle.Checkout.open({ transactionId: transaction, settings });
      initialized = true;
      if (sandbox) Paddle.Environment.set("sandbox");
      // This first time, Paddle opens the checkout named in the address by itself.
      Paddle.Initialize({ token, checkout: { settings }, eventCallback: (event) => listener?.(event) });
    }).catch(giveUp);
    return () => {
      left = true;
      clearTimeout(timer);
      if (!opened) return;
      listener = null;
      opened.Checkout.close();
      box?.replaceChildren();
    };
  }, [transaction, token, sandbox, resolvedTheme]);

  const money = (value: number) =>
    new Intl.NumberFormat("en", { style: "currency", currency: order!.currency_code, trailingZeroDisplay: "stripIfInteger" }).format(value);
  const cycle = order?.items.find((item) => item.billing_cycle)?.billing_cycle;
  const every = cycle && (cycle.frequency === 1 ? cycle.interval : `${cycle.frequency} ${cycle.interval}s`);
  const renews = order?.recurring_totals;
  return (
    <div className={styles.checkout}>
      <section className={styles.summary} aria-label="Order summary">
        <h1>{order ? order.items.map((item) => item.product.name).join(", ") : "Checkout"}</h1>
        <p>Paddle takes the payment. Beacon never sees your card.</p>
        {order && (
          <>
            <p className={styles.price}>
              {money(renews?.total ?? order.totals.total)} {every && <small>a {every}</small>}
            </p>
            <dl className={styles.totals}>
              <div><dt>Subtotal</dt><dd>{money(order.totals.subtotal)}</dd></div>
              <div><dt>Tax</dt><dd>{money(order.totals.tax)}</dd></div>
              <div><dt>Due today</dt><dd>{money(order.totals.total)}</dd></div>
            </dl>
            {renews && every && (
              <p className={styles.fine}>
                Renews every {every} at {money(renews.total)}, tax included, until you cancel. You can cancel any time from Billing.
              </p>
            )}
          </>
        )}
      </section>
      <section className={styles.card} data-state={state} aria-label="Payment">
        <div ref={frame} className={`${frameTarget} ${styles.frame}`} hidden={state === "failed"} />
        <div role="status">
          {state === "opening" && <div className={styles.wait}><span className="spinner" />Opening checkout…</div>}
          {state === "paid" && <p className="sr-only">Payment received</p>}
          {state === "failed" && (
            <div className={styles.wait}>
              <h2>Checkout didn’t open</h2>
              <p>A content blocker or a lost connection can cause this. You haven’t been charged.</p>
              <Button type="button" onClick={() => location.reload()}>Try again</Button>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
