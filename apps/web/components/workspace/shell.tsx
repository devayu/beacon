"use client";
import { ScreenTransition } from "@/components/screen-transition";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUpRight,
  CircleHelp,
  Crosshair,
  Globe2,
  History,
  Layers,
  Menu,
  PanelLeft,
  ChevronDown,
  Search,
  X,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Kbd, LensMark } from "@/components/lens";
import { ThemeToggle } from "@/components/theme-toggle";
import { UserMenu } from "@/components/sidebar/sidebar-user-menu";
import { groupByProject, projectIconProps } from "@/lib/url";

import RegisterRouteForm from "@/components/dashboard/register-route-form";
import type { getHistory } from "@/app/dal/overview/get-last-runs";
import { ProjectIcon } from "./project-icon";
import { RecentScans } from "./recent-scans";
import { Projects, PageTree } from "./project-index";
import type { ShellRoute } from "@/lib/workspace-page";

const nav = [
  { title: "Projects", url: "/routes", icon: Layers },
  { title: "Issues", url: "/issues", icon: Crosshair },
  { title: "Scans", url: "/history", icon: History },
];

export function WorkspaceShell({
  routes,
  scans,
  user,
  children,
}: {
  routes: ShellRoute[];
  scans: Awaited<ReturnType<typeof getHistory>>["scans"];
  user: { name: string; email: string };
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const scanning = routes.some((route) => route.scanning);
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
  const activeId = pathname.startsWith("/routes/")
    ? pathname.split("/")[2]
    : undefined;
  const [showPages, setShowPages] = useState(false);
  const [closed, setClosed] = useState<string[]>([]);
  const collapsed = !!activeId && !showPages;
  const activeSite = groups.find(([, pages]) =>
    pages.some((page) => page.id === activeId),
  )?.[0];
  const matches =
    dialog !== "search"
      ? []
      : [
          ...nav.map((n) => ({ ...n, detail: "" })),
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
          <nav className="ws-rail" aria-label="Workspace">
            <button
              className="icon-action ws-close"
              aria-label="Close navigation"
              ref={dismiss}
              onClick={closeDrawer}
            >
              <X />
            </button>
            <Link
              href="/routes"
              aria-label="Beacon home"
              onClick={close}
              className="ws-rail-mark"
            >
              <LensMark />
            </Link>
            {nav.map((item) => {
              const active =
                item.url === "/routes"
                  ? pathname.startsWith("/routes")
                  : pathname.startsWith(item.url);
              return (
                <Link
                  key={item.url}
                  href={item.url}
                  className="ws-rail-btn"
                  aria-current={active ? "page" : undefined}
                  title={item.title}
                  onClick={close}
                >
                  <item.icon />
                  <span>{item.title}</span>
                </Link>
              );
            })}
            <button
              className="ws-rail-btn"
              title="Search (⌘ K)"
              onClick={() => setDialog("search")}
            >
              <Search />
              <span>
                Search<span className="sr-only"> workspace</span>
              </span>
            </button>
            {activeId && (
              <button
                className="ws-rail-btn ws-panel-toggle"
                aria-label={
                  collapsed ? "Show project pages" : "Hide project pages"
                }
                aria-expanded={!collapsed}
                aria-controls="project-panel"
                onClick={() => setShowPages((open) => !open)}
              >
                <PanelLeft />
                <span>Pages</span>
              </button>
            )}
            <ThemeToggle rail />
            <button
              className="ws-rail-btn"
              title="Keyboard shortcuts"
              onClick={() => setDialog("keys")}
            >
              <CircleHelp />
              <span>
                Help<span className="sr-only"> with keyboard shortcuts</span>
              </span>
            </button>
            {collapsed && <UserMenu user={user} compact />}
          </nav>
          <aside
            className="ws-panel surface"
            id="project-panel"
            aria-label="Projects"
          >
            <div className="ws-panel-head">
              <h2>Projects</h2>
              <RegisterRouteForm compact />
            </div>
            <div className="ws-panel-scroll">
              {groups.map(([site, pages]) => {
                if (activeSite && site !== activeSite) return null;
                const folded = closed.includes(site);
                return (
                  <section
                    key={site}
                    className="ws-group surface-group"
                    data-closed={folded}
                  >
                    <button
                      className="ws-group-head"
                      aria-expanded={!folded}
                      onClick={() =>
                        setClosed((previous) =>
                          folded
                            ? previous.filter((key) => key !== site)
                            : [...previous, site],
                        )
                      }
                    >
                      <ProjectIcon {...projectIconProps(pages)} />
                      <bdi className="truncate">{site}</bdi>
                      <ChevronDown className="ws-chev" aria-hidden />
                    </button>
                    <div className="ws-group-rows" inert={folded}>
                      <div>
                        <PageTree
                          pages={pages}
                          currentId={activeId}
                          onNavigate={close}
                        />
                      </div>
                    </div>
                  </section>
                );
              })}
              {!routes.length && (
                <p className="px-3 py-2 text-sm text-ink-3">
                  Add a page to start scanning.
                </p>
              )}
              <RecentScans scans={scans} onNavigate={close} />
            </div>
            <UserMenu user={user} />
          </aside>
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
              href="/routes"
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
                  Find pages by name or URL.
                </DialogDescription>
                <input
                  type="search"
                  aria-label="Search pages"
                  placeholder="Search pages…"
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
  );
}
