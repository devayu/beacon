"use client";
import { Button } from "@/components/ui/button";
export default function ErrorPage({ reset }: { reset: () => void }) {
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
