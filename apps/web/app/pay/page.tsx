import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { AuthLayout } from "@/components/auth-layout";
import { Checkout } from "@/components/checkout";
import { Brand } from "@/components/lens";
import IconButton from "@/components/ui/icon-button";
import { checkoutSetup } from "@/lib/billing";
import styles from "./pay.module.css";

export const metadata: Metadata = { title: "Checkout", robots: { index: false }, referrer: "origin" };

// Paddle's emails link here too, so it works without signing in.
export default async function PayPage({ searchParams }: { searchParams: Promise<{ _ptxn?: string | string[] }> }) {
  const { _ptxn: transaction } = await searchParams;
  const valid = typeof transaction === "string" && /^txn_[a-z\d]{26}$/.test(transaction);
  if (!checkoutSetup || !valid)
    return (
      <AuthLayout>
        <h1>Checkout link not found</h1>
        <p className="mb-5 text-muted-foreground">Open the checkout again from Billing.</p>
        <IconButton href="/billing">Go to Billing</IconButton>
      </AuthLayout>
    );
  return (
    <main className={styles.page}>
      <header className={styles.head}>
        <Brand />
        <Link href="/billing" className="quiet-link inline-flex min-h-11 items-center gap-2 text-sm text-ink-3 hover:text-ink">
          <ArrowLeft size={16} aria-hidden /> Back to Billing
        </Link>
      </header>
      <Checkout {...checkoutSetup} transaction={transaction} />
    </main>
  );
}
