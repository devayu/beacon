"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useRef, useState, useTransition } from "react";
import { startGuestScan } from "@/app/actions/scan/start-guest-scan";
import { Button } from "@/components/ui/button";
import { useTurnstile } from "@/hooks/useTurnstile";
import styles from "./scan-form.module.css";

/** Scans one page without an account. */
export function ScanForm({
  siteKey,
  url = "",
  note,
}: {
  siteKey?: string;
  url?: string;
  note?: React.ReactNode;
}) {
  const id = useId();
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [pending, startTransition] = useTransition();
  const [failure, setFailure] = useState<{ error: string; signUp?: boolean }>();
  // React resets the field after each submit. Reset it to what was entered.
  const [entered, setEntered] = useState(url);
  const { box, prepare, getToken } = useTurnstile(siteKey);

  // A form action, so a press before the page is ready is kept and replayed.
  function submit(form: FormData) {
    if (pending) return;
    const value = String(form.get("url") ?? "");
    setEntered(value);
    setFailure(undefined);
    startTransition(async () => {
      let result: Awaited<ReturnType<typeof startGuestScan>>;
      try {
        result = await startGuestScan({ url: value, token: await getToken() });
      } catch {
        result = {
          error:
            "We couldn’t start the scan. Check your connection and try again.",
        };
      }
      if ("error" in result) {
        setFailure(result);
        if (!result.signUp) input.current?.focus();
        return;
      }
      router.push("/scan/" + result.id);
      // The visitor is on their report now. A new id is a new page anyway.
      router.refresh();
    });
  }

  return (
    <form className={styles.form} action={submit} noValidate>
      <label htmlFor={id} className="sr-only">
        Page to scan
      </label>
      <div className={styles.field}>
        <input
          ref={input}
          id={id}
          name="url"
          type="text"
          inputMode="url"
          autoComplete="url"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="example.com/pricing"
          defaultValue={entered}
          readOnly={pending}
          aria-invalid={!!failure && !failure.signUp}
          aria-describedby={failure ? `${id}-error` : `${id}-note`}
          onFocus={prepare}
        />
        <Button type="submit" size="lg" aria-disabled={pending}>
          {pending ? "Checking page…" : "Scan page"}
        </Button>
      </div>
      <div ref={box} className={styles.check} />
      {failure ? (
        <p id={`${id}-error`} role="alert" className={styles.error}>
          {failure.error}{" "}
          {failure.signUp && (
            <Link href="/sign-up">Create an account to keep scanning</Link>
          )}
        </p>
      ) : (
        <p id={`${id}-note`} className={styles.note}>
          {note ?? "Your first scan is free. No account needed."}
        </p>
      )}
    </form>
  );
}
