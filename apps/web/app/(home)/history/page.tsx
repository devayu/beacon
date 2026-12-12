import Link from "next/link";
import { getHistory } from "@/app/dal/overview/get-last-runs";
import { History } from "@/components/dashboard/history";
import { Button } from "@/components/ui/button";
import { ArrowLeft, ArrowRight } from "lucide-react";

export const metadata = { title: "Scan history" };
export default async function HistoryPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const index = Number((await searchParams).page);
  const page =
    Number.isInteger(index) && index > 0 && index < 1000000 ? index : 1;
  const { scans, hasMore } = await getHistory(page);
  return (
    <div className="ws-page">
      <header className="ws-heading">
        <div>
          <h1>Scans</h1>
          <p>Every scan attempt, most recent first</p>
        </div>
      </header>
      <History scans={scans} />
      <nav
        aria-label="Scan history pages"
        className="mt-5 flex gap-3 justify-end"
      >
        {page > 1 && (
          <Button asChild variant="secondary">
            <Link href={"/history?page=" + (page - 1)}>
              <ArrowLeft />
              Newer scans
            </Link>
          </Button>
        )}
        {hasMore && (
          <Button asChild variant="secondary">
            <Link href={"/history?page=" + (page + 1)}>
              Older scans
              <ArrowRight />
            </Link>
          </Button>
        )}
      </nav>
    </div>
  );
}
