import Link from "next/link";
import { Button } from "@/components/ui/button";
export default function MissingRoute() {
  return (
    <div className="ws-page">
      <div className="surface flex flex-col items-start gap-3 p-8">
        <h1 className="text-2xl">Page unavailable</h1>
        <p className="text-ink-3">It may have been removed, or the link is wrong.</p>
        <Button asChild variant="secondary">
          <Link href="/overview">Back to overview</Link>
        </Button>
      </div>
    </div>
  );
}
