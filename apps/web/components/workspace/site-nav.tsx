"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

const sections = [
  { path: "", title: "Overview" },
  { path: "/routes", title: "Routes" },
  { path: "/environments", title: "Environments" },
  { path: "/issues", title: "Issues" },
  { path: "/scans", title: "Scans" },
  { path: "/journeys", title: "Journeys" },
  { path: "/assessments", title: "Assessments" },
  { path: "/monitoring", title: "Monitoring" },
  { path: "/settings", title: "Settings" },
];

export function SiteNav({ id }: { id: string }) {
  const path = usePathname().slice(`/websites/${id}`.length);
  const nav = useRef<HTMLElement>(null);
  useEffect(() => {
    // On a narrow screen the sections scroll sideways. Keep the open one in view.
    const box = nav.current;
    const link = box?.querySelector<HTMLElement>("[aria-current]");
    if (box && link) box.scrollLeft = link.offsetLeft - (box.clientWidth - link.offsetWidth) / 2;
  }, [path]);
  return (
    <nav aria-label="Website sections" className="site-nav" ref={nav}>
      <ul>
        {sections.map((section) => {
          const current = section.path ? path === section.path || path.startsWith(section.path + "/") : !path;
          return (
            <li key={section.path}>
              <Link href={`/websites/${id}${section.path}`} aria-current={current ? "page" : undefined}>
                {section.title}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
