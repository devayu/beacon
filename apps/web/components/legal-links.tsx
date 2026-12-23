import Link from "next/link";

const className =
  "inline-flex min-h-11 items-center text-ink hover:underline underline-offset-4";

/** Google checks that the home page links to the privacy page. */
export function LegalLinks() {
  return (
    <nav aria-label="Legal" className="flex gap-5">
      <Link href="/privacy" className={className}>
        Privacy
      </Link>
      <Link href="/terms" className={className}>
        Terms
      </Link>
    </nav>
  );
}
