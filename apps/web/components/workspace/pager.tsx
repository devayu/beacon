import Link from "next/link";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";

export function Pager({
  page,
  pages,
  query,
  label,
}: {
  page: number;
  pages: number;
  query: Record<string, string | undefined>;
  label: string;
}) {
  if (pages < 2) return null;
  const to = (next: number) => {
    const params = new URLSearchParams(Object.entries(query).filter((entry): entry is [string, string] => !!entry[1]));
    params.set("p", String(next));
    return "?" + params;
  };
  return (
    <nav aria-label={label} className="pager">
      <span>
        Page {page} of {pages}
      </span>
      {page > 1 && (
        <Button asChild variant="secondary">
          <Link href={to(page - 1)}>
            <ArrowLeft /> Previous
          </Link>
        </Button>
      )}
      {page < pages && (
        <Button asChild variant="secondary">
          <Link href={to(page + 1)}>
            Next <ArrowRight />
          </Link>
        </Button>
      )}
    </nav>
  );
}
