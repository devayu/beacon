import { notFound, redirect } from "next/navigation";
import { getGuestReport } from "@/app/dal/guest/get-guest-scan";
import { Brand } from "@/components/lens";
import { RouteLens } from "@/components/lens/route-lens";
import { SaveReport } from "@/components/save-report";
import { ScanForm } from "@/components/scan-form";
import { ScreenTransition } from "@/components/screen-transition";
import { ThemeToggle } from "@/components/theme-toggle";
import { Toaster } from "@/components/ui/sonner";
import { providers } from "@/lib/auth";
import { providerErrorMessage } from "@/lib/provider-error";
import { turnstileKey } from "@/lib/turnstile";
import "../../(home)/kit.css";
import "../../(home)/workspace.css";
import styles from "./scan.module.css";

export const metadata = {
  title: "Your scan",
  robots: { index: false, follow: false },
};

function timeLeft(until: Date) {
  const hours = Math.ceil((until.getTime() - Date.now()) / 3_600_000);
  if (hours <= 1) return "in less than an hour";
  return `in ${hours} hours`;
}

export default async function ScanPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ issue?: string; error?: string | string[] }>;
}) {
  const [{ id }, { issue, error }] = await Promise.all([params, searchParams]);
  const scan = await getGuestReport(id);
  if (!scan) notFound();
  // Signing up or in moves the scan to the account. Continue there.
  if ("savedTo" in scan) redirect("/routes/" + scan.savedTo);
  const { page, history, expiresAt } = scan;
  const { report } = history;
  const path = "/scan/" + id;

  return (
    <ScreenTransition>
      <div className={styles.screen} data-screen="">
        <header className={styles.bar}>
          <Brand />
          <div className={styles.actions}>
            {report && (
              <p className={styles.expiry} suppressHydrationWarning>
                Deleted {timeLeft(expiresAt)}
              </p>
            )}
            <ThemeToggle />
            {report && (
              <SaveReport
                path={path}
                providers={providers}
                providerError={providerErrorMessage(error)}
              />
            )}
          </div>
        </header>
        <main className={styles.report}>
          {report || page.scanning ? (
            <RouteLens
              key={report?.id ?? page.id}
              route={page}
              history={history}
              issueId={issue}
              visitorPath={path}
            />
          ) : (
            <div className={`surface canvas-texture ${styles.failed}`}>
              <h1>We couldn’t scan this page</h1>
              <p>
                It may block automated browsers, or it took too long to load.
                This didn’t use your free scan.
              </p>
              <ScanForm
                siteKey={turnstileKey}
                url={page.url}
                note="Try again, or enter another page."
              />
            </div>
          )}
        </main>
      </div>
      <Toaster closeButton position="bottom-right" />
    </ScreenTransition>
  );
}
