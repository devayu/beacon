"use client";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { crashed } from "@/lib/crashed";
export default function ErrorPage({ error, reset }: { error: Error; reset: () => void }) {
  useEffect(() => crashed(error), [error]);
  return (
    <div className="ws-page">
      <div role="alert" className="surface flex flex-col items-start gap-3 p-8">
        <h1 className="text-2xl">Couldn’t load this page</h1>
        <p className="text-ink-3">Check your connection and try again.</p>
        <Button onClick={reset}>Try again</Button>
      </div>
    </div>
  );
}
