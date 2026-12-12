import Link from "next/link";
import { cn } from "@/lib/utils";

export function LensMark({ className }: { className?: string }) {
  return <span aria-hidden="true" className={cn("lens-mark", className)} />;
}

export function Brand({ href = "/", className }: { href?: string; className?: string }) {
  return (
    <Link
      href={href}
      className={cn(
        "inline-flex items-center gap-2.5 font-display text-lg font-semibold tracking-tight",
        className,
      )}
    >
      <LensMark />
      Beacon
    </Link>
  );
}
