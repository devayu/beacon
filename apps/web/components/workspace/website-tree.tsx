"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronDown } from "lucide-react";
import { projectIconProps } from "@/lib/url";
import type { ShellRoute } from "@/lib/workspace-page";
import { PageTree, TreeLines } from "./project-index";
import { ProjectIcon } from "./project-icon";

const most = 12;

/** Every website with its pages as a tree, under Websites in the navigation. */
export function WebsiteTree({
  websites,
  pages,
  onNavigate,
}: {
  websites: { id: string; name: string; host: string }[];
  /** Sorted by address, keyed by website. */
  pages: Map<string, ShellRoute[]>;
  onNavigate: () => void;
}) {
  const [, area, id] = usePathname().split("/");
  const page = area === "routes" ? id : undefined;
  const open = area === "websites" ? id : websites.find((site) => pages.get(site.id)?.some((item) => item.id === page))?.id;
  // What someone folded or unfolded stays that way.
  const [chosen, setChosen] = useState<Record<string, boolean>>({});
  if (!websites.length) return null;
  const shown = websites.filter((site, index) => index < most || site.id === open);
  return (
    <ul className="ws-tree" aria-label="Your websites">
      {shown.map((site) => {
        const list = pages.get(site.id) ?? [];
        const unfolded = chosen[site.id] ?? (site.id === open || websites.length <= 3);
        return (
          <li key={site.id} className="ws-group" data-closed={!unfolded}>
            <TreeLines />
            <div className="ws-group-head">
              <Link
                href={"/websites/" + site.id}
                title={site.host}
                aria-current={area === "websites" && site.id === id ? "page" : undefined}
                onClick={onNavigate}
              >
                {list.length ? <ProjectIcon {...projectIconProps(list)} size={16} /> : <ProjectIcon url={"https://" + site.host} size={16} />}
                <bdi className="truncate">{site.name}</bdi>
              </Link>
              {list.length > 0 && (
                <button
                  aria-label={(unfolded ? "Hide pages of " : "Show pages of ") + site.name}
                  aria-expanded={unfolded}
                  onClick={() => setChosen((now) => ({ ...now, [site.id]: !unfolded }))}
                >
                  <ChevronDown className="ws-chev" aria-hidden />
                </button>
              )}
            </div>
            <div className="ws-group-rows" inert={!unfolded}>
              <div>{list.length > 0 && <PageTree nested pages={list} currentId={page} onNavigate={onNavigate} />}</div>
            </div>
          </li>
        );
      })}
      {websites.length > shown.length && (
        <li>
          <TreeLines />
          <Link href="/websites" className="ws-tree-more" onClick={onNavigate}>
            {websites.length - shown.length} more
          </Link>
        </li>
      )}
    </ul>
  );
}
