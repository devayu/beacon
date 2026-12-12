"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import {
  ArrowUpRight,
  ChevronDown,
  CircleHelp,
  Crosshair,
  Globe2,
  History,
  Layers,
  Menu,
  Search,
  X,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Kbd, LensMark, SevDot, SevDots } from "@/components/lens";
import { UserMenu } from "@/components/sidebar/sidebar-user-menu";
import RegisterRouteForm from "@/components/dashboard/register-route-form";
import { ScanTime } from "@/components/dashboard/scan-time";
import { impacts, type Impact } from "@/lib/issues";
import { host, pagePath } from "@/lib/url";

export type ShellRoute = {
  id: string;
  name: string;
  url: string;
  scannedAt?: Date;
  scanning: boolean;
  failed: boolean;
  impacts: Impact[];
};
export type ShellScan = {
  id: string;
  routeId: string;
  name: string;
  status: string;
  count: number;
  createdAt: Date;
};

const nav = [
  { title: "Pages", url: "/routes", icon: Layers },
  { title: "Issues", url: "/issues", icon: Crosshair },
  { title: "Scans", url: "/history", icon: History },
];

function worst(list: Impact[]) {
  return impacts.find((i) => list.includes(i));
}

function RouteRow({
  route,
  current,
  onNavigate,
}: {
  route: ShellRoute;
  current: boolean;
  onNavigate: () => void;
}) {
  const top = worst(route.impacts);
  const open = route.impacts.length;
  return (
    <Link
      href={"/routes/" + route.id}
      onClick={onNavigate}
      aria-current={current ? "page" : undefined}
      className="ws-row"
    >
      <span className="ws-row-status">
        {route.scanning ? (
          <span className="spinner" aria-label="Scanning" />
        ) : top ? (
          <SevDot impact={top} />
        ) : route.scannedAt ? (
          <SevDot impact="OK" />
        ) : (
          <i className="ws-row-empty" aria-hidden="true" />
        )}
      </span>
      <span className="min-w-0">
        <b className="truncate">
          <bdi>{pagePath(route.name, route.url)}</bdi>
        </b>
        <small>
          {route.scanning ? (
            "Scanning…"
          ) : route.failed && !route.scannedAt ? (
            "Last scan failed"
          ) : route.scannedAt ? (
            <>
              {open ? `${open} open` : "Clean"} ·{" "}
              <ScanTime date={route.scannedAt} short />
              <SevDots impacts={route.impacts} />
            </>
          ) : (
            "Not scanned yet"
          )}
        </small>
      </span>
    </Link>
  );
}

export function WorkspaceShell({
  routes,
  scans,
  user,
  children,
}: {
  routes: ShellRoute[];
  scans: ShellScan[];
  user: { name: string; email: string };
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [drawer, setDrawer] = useState(false);
  const [dialog, setDialog] = useState<"search" | "keys" | null>(null);
  const [query, setQuery] = useState("");
  const [closed, setClosed] = useState<string[]>([]);
  const currentId = pathname.startsWith("/routes/")
    ? pathname.split("/")[2]
    : undefined;

  const groups = useMemo(() => {
    const map = new Map<string, ShellRoute[]>();
    for (const r of routes) map.set(host(r.url), [...(map.get(host(r.url)) ?? []), r]);
    return [...map.entries()];
  }, [routes]);

  const matches = [
    ...nav.map((n) => ({ ...n, detail: "" })),
    ...routes.map((r) => ({
      title: r.name,
      url: "/routes/" + r.id,
      icon: Globe2,
      detail: r.url,
    })),
  ].filter((m) =>
    [m.title, m.detail].join(" ").toLowerCase().includes(query.trim().toLowerCase()),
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

  useEffect(() => setDrawer(false), [pathname]);

  return (
    <div className="ws">
      <a href="#content" className="skip-link">
        Skip to content
      </a>
      <div className="ws-nav" data-open={drawer}>
        <nav className="ws-rail" aria-label="Workspace">
          <Link href="/routes" aria-label="Beacon home" className="ws-rail-mark">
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
                <span className="sr-only">{item.title}</span>
              </Link>
            );
          })}
          <button
            className="ws-rail-btn"
            title="Search (⌘ K)"
            onClick={() => setDialog("search")}
          >
            <Search />
            <span className="sr-only">Search workspace</span>
          </button>
          <button
            className="ws-rail-btn mt-auto"
            title="Keyboard shortcuts"
            onClick={() => setDialog("keys")}
          >
            <CircleHelp />
            <span className="sr-only">Keyboard shortcuts</span>
          </button>
        </nav>

        <aside className="ws-panel surface" aria-label="Pages">
          <div className="ws-panel-head">
            <h2>Pages</h2>
            <div className="flex gap-1">
              <RegisterRouteForm compact />
              <button
                className="icon-action ws-close"
                aria-label="Close navigation"
                onClick={() => setDrawer(false)}
              >
                <X />
              </button>
            </div>
          </div>
          <div className="ws-panel-scroll">
            {groups.map(([site, list]) => {
              const isClosed = closed.includes(site);
              return (
                <section
                  key={site}
                  className="ws-group surface-group"
                  data-closed={isClosed}
                >
                  <button
                    className="ws-group-head"
                    aria-expanded={!isClosed}
                    onClick={() =>
                      setClosed((c) =>
                        isClosed ? c.filter((s) => s !== site) : [...c, site],
                      )
                    }
                  >
                    <Globe2 className="size-4 text-ink-3" />
                    <bdi className="truncate">{site}</bdi>
                    <ChevronDown className="ws-chev" />
                  </button>
                  <div className="ws-group-rows">
                    <div>
                      {list.map((r) => (
                        <RouteRow
                          key={r.id}
                          route={r}
                          current={r.id === currentId}
                          onNavigate={close}
                        />
                      ))}
                    </div>
                  </div>
                </section>
              );
            })}
            {!routes.length && (
              <p className="px-3 py-2 text-[13.5px] text-ink-3">
                Add a page to start scanning.
              </p>
            )}
            {scans.length > 0 && (
              <section aria-labelledby="recent-scans" className="mt-3">
                <h3 id="recent-scans" className="ws-label">
                  Recent scans
                </h3>
                {scans.map((s) => {
                  const done = s.status === "COMPLETED";
                  const failed = s.status === "FAILED";
                  return (
                    <Link
                      key={s.id}
                      className="ws-row"
                      href={`/routes/${s.routeId}${done ? "?run=" + s.id : ""}`}
                      onClick={close}
                    >
                      <span className="ws-row-status">
                        {done ? (
                          s.count ? (
                            <i className="sev-dot" data-sev="" aria-hidden="true" />
                          ) : (
                            <SevDot impact="OK" />
                          )
                        ) : failed ? (
                          <SevDot impact="CRITICAL" />
                        ) : (
                          <span className="spinner" />
                        )}
                      </span>
                      <span className="min-w-0">
                        <b className="truncate">
                          <bdi>{s.name}</bdi>
                        </b>
                        <small>
                          <ScanTime date={s.createdAt} short /> ·{" "}
                          {done
                            ? s.count
                              ? `${s.count} found`
                              : "clean"
                            : failed
                              ? "failed"
                              : "running"}
                        </small>
                      </span>
                    </Link>
                  );
                })}
              </section>
            )}
          </div>
          <UserMenu user={user} />
        </aside>
      </div>
      <button
        className="ws-scrim"
        data-open={drawer}
        aria-hidden={!drawer}
        tabIndex={-1}
        onClick={() => setDrawer(false)}
      />

      <div className="ws-main">
        <header className="ws-mobilebar">
          <button
            className="icon-action"
            aria-label="Open navigation"
            aria-expanded={drawer}
            onClick={() => setDrawer(true)}
          >
            <Menu />
          </button>
          <Link href="/routes" className="flex items-center gap-2 font-display font-semibold">
            <LensMark /> Beacon
          </Link>
          <button
            className="icon-action ms-auto"
            aria-label="Search workspace"
            onClick={() => setDialog("search")}
          >
            <Search />
          </button>
        </header>
        <main id="content" tabIndex={-1} className="ws-content">
          {children}
        </main>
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
                <div className="flex items-center justify-between text-sm" key={label as string}>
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
                    e.currentTarget.nextElementSibling?.querySelector("a")?.click();
                }}
              />
              <div className="-mx-2 max-h-[48dvh] overflow-y-auto overscroll-contain">
                {matches.map((m) => (
                  <Link className="ws-row items-center" key={m.url} href={m.url} onClick={close}>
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
  );
}
