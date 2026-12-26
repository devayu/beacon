"use client";
import { useParams, usePathname } from "next/navigation";
import { useEffect } from "react";

let last = "";

/** Counts which pages get opened. No cookies, and ids in the address are replaced with their name. */
export function Visits() {
  const path = usePathname();
  const params = useParams();
  const page = path
    .split("/")
    .map((part) => {
      const name = Object.keys(params).find((name) => params[name] === part);
      return name ? `[${name}]` : part;
    })
    .join("/");
  useEffect(() => {
    if (page === last) return;
    // Only the first page has a referrer. Later ones came from here.
    const from = !last && document.referrer ? new URL(document.referrer).origin + "/" : "";
    last = page;
    navigator.sendBeacon("/api/visit", JSON.stringify({ page, from: from === location.origin + "/" ? "" : from }));
  }, [page]);
  return null;
}
