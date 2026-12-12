import Link from "next/link";
import { cn } from "@/lib/utils";

/** Circular beam mark, also used by app/icon.svg. */
export function LensMark({ className }: { className?: string }) {
  return (
    <svg
      className={cn("lens-mark", className)}
      viewBox="0 0 32 32"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M1.7 11.5a15 15 0 0 1 23.9-7L1.7 11.5Z" />
      <path d="M1.04 14.9 28 7a15 15 0 0 1 0 18L1.04 17.1a15 15 0 0 1 0-2.2Z" />
      <path opacity=".76" d="M1.7 20.5 25.6 27.5a15 15 0 0 1-23.9-7Z" />
    </svg>
  );
}

export function Brand({
  href = "/",
  className,
}: {
  href?: string;
  className?: string;
}) {
  return (
    <Link
      href={href}
      className={cn(
        "inline-flex items-center gap-2 font-display text-[23px] text-ink font-semibold tracking-tight",
        className,
      )}
    >
      <LensMark />
      Beacon
    </Link>
  );
}
