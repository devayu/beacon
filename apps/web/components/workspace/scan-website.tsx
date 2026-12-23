"use client";

import { usePathname } from "next/navigation";
import { ScanLine } from "lucide-react";
import { toast } from "sonner";
import { scanWebsite } from "@/app/actions/scan/schedule-scan";
import { Button, type ButtonVariants } from "@/components/ui/button";
import { useAction, useCan } from "@/components/kit/form";

const ownAction = ["journeys", "monitoring", "settings"];

export function ScanWebsiteButton({
  id,
  pages,
  busy,
  ids,
  environmentId,
  label = "Scan website",
  variant = "secondary",
  main,
}: {
  /** The page header's button. It steps back where a section has its own main action. */
  main?: boolean;
  id: string;
  pages: number;
  busy?: boolean;
  ids?: string[];
  environmentId?: string;
  label?: string;
  variant?: ButtonVariants["variant"];
}) {
  const { pending, run } = useAction();
  const section = usePathname().split("/")[3];
  if (!useCan("scan")) return null;
  return (
    <Button
      variant={main && !ownAction.includes(section ?? "") ? "default" : variant}
      disabled={pending || busy || !pages}
      onClick={() =>
        run(async () => {
          const result = await scanWebsite(id, ids, environmentId);
          if (result.error !== null) toast.error(result.error);
          else toast.success(`${result.pages} ${result.pages === 1 ? "page" : "pages"} queued`);
          return result;
        })
      }
    >
      {busy ? <span className="spinner" /> : <ScanLine />}
      {busy ? "Scanning…" : pending ? "Starting…" : label}
    </Button>
  );
}
