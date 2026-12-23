"use client";
import { ScreenTransition } from "@/components/screen-transition";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUpRight,
  Blocks,
  ChartNoAxesColumn,
  CreditCard,
  FileText,
  Gauge,
  Globe,
  Globe2,
  History,
  ListChecks,
  Menu,
  PanelLeft,
  Search,
  Settings2,
  Users,
  X,
} from "lucide-react";
import type { Permission } from "@beacon/core";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Permissions, PlanUse } from "@/components/kit/form";
import type { PageUse } from "@/lib/page-limit";
import { Kbd, LensMark } from "@/components/lens";
import { ThemeToggle } from "@/components/theme-toggle";
import { UserMenu } from "@/components/sidebar/sidebar-user-menu";
import { groupByProject } from "@/lib/url";
import type { ShellRoute } from "@/lib/workspace-page";
import RegisterRouteForm from "@/components/dashboard/register-route-form";
import { Projects } from "./project-index";
import { WebsiteTree } from "./website-tree";
import { WorkspaceSwitcher, type WorkspaceOption } from "./workspace-switcher";

const nav = [
  {
    title: "Workspace",
    links: [
      { title: "Overview", url: "/overview", icon: Gauge },
      { title: "Websites", url: "/websites", icon: Globe },
      { title: "All issues", url: "/issues", icon: ListChecks },
      { title: "Scan history", url: "/history", icon: History },
      { title: "Analytics", url: "/analytics", icon: ChartNoAxesColumn },
      { title: "Reports", url: "/reports", icon: FileText },
    ],
  },
  {
    title: "Management",
    links: [
      { title: "Integrations", url: "/integrations", icon: Blocks },
      { title: "Team", url: "/team", icon: Users },
      { title: "Billing", url: "/billing", icon: CreditCard },
      { title: "Settings", url: "/settings", icon: Settings2 },
    ],
  },
];

export function WorkspaceShell({
  routes,
  websites,
  workspace,
  workspaces,
  can,
  busy,
  use,
  user,
  children,
}: {
  routes: ShellRoute[];
  websites: { id: string; name: string; host: string }[];
  workspace: WorkspaceOption;
  workspaces: WorkspaceOption[];
  can: Record<Permission, boolean>;
  /** Something other than a page scan is running. */
  busy: boolean;
  use: PageUse | null;
  user: { name: string; email: string };
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const scanning = busy || routes.some((route) => route.scanning);
  useEffect(() => {
    if (!scanning) {
      const next = routes.reduce(
        (time, route) =>
          route.nextScanAt && !route.monitoringPaused
            ? Math.min(time, route.nextScanAt.getTime())
            : time,
        Infinity,
      );
      if (!Number.isFinite(next)) return;
      const delay = Math.min(
        2_147_483_647,
        Math.max(10_000, next - Date.now() + 3500),
      );
      const timer = setTimeout(() => router.refresh(), delay);
      return () => clearTimeout(timer);
    }
    const timer = setInterval(() => router.refresh(), 3500);
    return () => clearInterval(timer);
  }, [scanning, routes, router]);
  const [drawer, setDrawer] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const dismiss = useRef<HTMLButtonElement>(null);
  const [dialog, setDialog] = useState<"search" | "keys" | null>(null);
  const [query, setQuery] = useState("");
  const groups = useMemo(() => {
    const projects = groupByProject(routes);
    const order = new Intl.Collator("en", { numeric: true });
    for (const [, pages] of projects) {
      pages.sort((a, b) => order.compare(a.url, b.url));
    }
    return projects;
  }, [routes]);
  const bySite = useMemo(
    () => new Map(groups.flatMap(([, pages]) => (pages[0]?.projectId ? [[pages[0].projectId, pages] as const] : []))),
    [groups],
  );
  // A report needs the width, so the navigation starts as icons there.
  const report = pathname.startsWith("/routes/");
  const [narrow, setNarrow] = useState({ report: true, other: false });
  const place = report ? "report" : "other";
  const collapsed = narrow[place];
  const matches =
    dialog !== "search"
      ? []
      : [
          ...nav.flatMap((group) => group.links.map((link) => ({ ...link, detail: "" }))),
          ...websites.map((site) => ({
            title: site.name,
            url: "/websites/" + site.id,
            icon: Globe,
            detail: site.name === site.host ? "Website" : site.host,
          })),
          ...routes.map((r) => ({
            title: r.name,
            url: "/routes/" + r.id,
            icon: Globe2,
            detail: r.url,
          })),
        ].filter((m) =>
          [m.title, m.detail]
            .join(" ")
            .toLowerCase()
            .includes(query.trim().toLowerCase()),
        );

  function close() {
    setDrawer(false);
    setDialog(null);
    setQuery("");
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        if (document.querySelector('[role="dialog"]') && !dialog) return;
        e.preventDefault();
        setQuery("");
        setDialog(dialog === "search" ? null : "search");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [dialog]);

  useEffect(() => {
    setDrawer(false);
  }, [pathname]);

  useEffect(() => {
    if (!drawer) return;
    dismiss.current?.focus();
    const desktop = matchMedia("(min-width: 1024px)");
    const hide = () => setDrawer(false);
    desktop.addEventListener("change", hide);
    return () => desktop.removeEventListener("change", hide);
  }, [drawer]);

  function closeDrawer() {
    setDrawer(false);
    requestAnimationFrame(() => opener.current?.focus());
  }

  return (
    <Permissions.Provider value={can}><PlanUse.Provider value={use}>
    <Projects.Provider value={groups}>
      <div className="ws">
        <a href="#content" className="skip-link">
          Skip to content
        </a>
        <div
          className="ws-nav"
          data-open={drawer}
          data-collapsed={collapsed}
          id="workspace-navigation"
          onKeyDown={(event) => {
            if (
              drawer &&
              event.key === "Escape" &&
              !document.querySelector('[role="dialog"], [role="menu"]')
            )
              closeDrawer();
          }}
        >
          <div className="ws-brand">
            <Link href="/overview" aria-label="Beacon home" onClick={close}>
              <LensMark /> <span>Beacon</span>
            </Link>
            <button
              className="icon-action ws-find"
              aria-label="Search workspace"
              title="Search (⌘ K)"
              onClick={() => setDialog("search")}
            >
              <Search />
            </button>
            <button
              className="icon-action ws-collapse"
              aria-label={collapsed ? "Expand navigation" : "Collapse navigation"}
              title={collapsed ? "Expand navigation" : "Collapse navigation"}
              aria-expanded={!collapsed}
              aria-controls="workspace-navigation"
              onClick={() => setNarrow((now) => ({ ...now, [place]: !now[place] }))}
            >
              <PanelLeft />
            </button>
            <button
              className="icon-action ws-close"
              aria-label="Close navigation"
              ref={dismiss}
              onClick={closeDrawer}
            >
              <X />
            </button>
          </div>
          <WorkspaceSwitcher current={workspace} all={workspaces} />
          <nav className="ws-nav-scroll" aria-label="Main">
            {nav.map((group) => (
              <section key={group.title} className="ws-nav-group" aria-label={group.title}>
                <h2>{group.title}</h2>
                <ul>
                  {group.links.map((item) => {
                    const sites = item.url === "/websites";
                    const active =
                      pathname === item.url ||
                      // The tree marks the open website or page itself.
                      ((collapsed || !sites) && pathname.startsWith(item.url + "/")) ||
                      (collapsed && report && sites);
                    return (
                      <li key={item.url} className={sites ? "ws-nav-sites" : undefined}>
                        <Link
                          href={item.url}
                          className="ws-nav-link"
                          aria-current={active ? "page" : undefined}
                          aria-label={item.title}
                          title={collapsed ? item.title : undefined}
                          onClick={close}
                        >
                          <item.icon aria-hidden />
                          <span>{item.title}</span>
                        </Link>
                        {sites && can.edit && <RegisterRouteForm compact />}
                        {sites && <WebsiteTree websites={websites} pages={bySite} onNavigate={close} />}
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </nav>
          <div className="ws-nav-foot">
            <UserMenu user={user} compact={collapsed} onShortcuts={() => setDialog("keys")} />
          </div>
        </div>
        <button
          className="ws-scrim"
          data-open={drawer}
          aria-label="Dismiss navigation"
          aria-hidden={!drawer}
          tabIndex={-1}
          onClick={closeDrawer}
        />

        <div className="ws-main" inert={drawer}>
          <header className="ws-mobilebar">
            <button
              className="icon-action"
              aria-label="Open navigation"
              ref={opener}
              aria-controls="workspace-navigation"
              aria-expanded={drawer}
              onClick={() => setDrawer(true)}
            >
              <Menu />
            </button>
            <Link
              href="/overview"
              className="me-auto flex items-center gap-2 font-display font-semibold"
            >
              <LensMark /> Beacon
            </Link>
            <ThemeToggle />
            <button
              className="icon-action"
              aria-label="Search workspace"
              onClick={() => setDialog("search")}
            >
              <Search />
            </button>
          </header>
          <ScreenTransition key={pathname}>
            <main
              id="content"
              data-screen=""
              tabIndex={-1}
              className="ws-content"
            >
              {children}
            </main>
          </ScreenTransition>
        </div>

        <Dialog open={!!dialog} onOpenChange={(v) => !v && close()}>
          <DialogContent className="sm:max-w-md">
            {dialog === "keys" ? (
              <>
                <DialogTitle>Keyboard shortcuts</DialogTitle>
                <DialogDescription>
                  On Windows and Linux, use Ctrl in place of ⌘.
                </DialogDescription>
                {[
                  ["Search workspace", ["⌘", "K"]],
                  ["Next finding", ["J"]],
                  ["Previous finding", ["K"]],
                  ["Close dialog", ["Esc"]],
                ].map(([label, keys]) => (
                  <div
                    className="flex items-center justify-between text-sm"
                    key={label as string}
                  >
                    {label}
                    <span className="flex gap-1">
                      {(keys as string[]).map((k) => (
                        <Kbd key={k}>{k}</Kbd>
                      ))}
                    </span>
                  </div>
                ))}
              </>
            ) : (
              <>
                <DialogTitle>Search workspace</DialogTitle>
                <DialogDescription className="sr-only">
                  Find a website, a page or a screen.
                </DialogDescription>
                <input
                  type="search"
                  aria-label="Search websites and pages"
                  placeholder="Search websites and pages…"
                  value={query}
                  onChange={(e) => setQuery(e.currentTarget.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.nativeEvent.isComposing)
                      e.currentTarget.nextElementSibling
                        ?.querySelector("a")
                        ?.click();
                  }}
                />
                <div className="-mx-2 max-h-[48dvh] overflow-y-auto overscroll-contain">
                  {matches.map((m) => (
                    <Link
                      className="ws-row items-center"
                      key={m.url}
                      href={m.url}
                      onClick={close}
                    >
                      <m.icon className="size-4 text-ink-3" />
                      <span className="min-w-0 break-all">
                        <b>{m.title}</b>
                        {m.detail && <small>{m.detail}</small>}
                      </span>
                      <ArrowUpRight className="ms-auto size-4 text-ink-3" />
                    </Link>
                  ))}
                  {!matches.length && (
                    <p role="status" className="px-2 text-sm text-ink-3">
                      No matches. Try part of a page name or URL.
                    </p>
                  )}
                </div>
              </>
            )}
          </DialogContent>
        </Dialog>
      </div>
    </Projects.Provider>
    </PlanUse.Provider></Permissions.Provider>
  );
}
