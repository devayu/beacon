import { ScreenTransition } from "@/components/screen-transition";
import Link from "next/link";
import {
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  Plus,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Brand, LensMark } from "@/components/lens";
import { GlassGround } from "@/components/landing/glass-ground";
import { motionScript } from "@/components/landing/motion-script";
import { ReportTour } from "@/components/landing/report-tour";
import { SiteHeader } from "@/components/landing/site-header";
import { WorkspaceTour } from "@/components/landing/workspace-tour";
import { LegalLinks } from "@/components/legal-links";
import { ScanForm } from "@/components/scan-form";
import { getFreeScan } from "@/app/dal/guest/get-guest-scan";
import { getServerUser } from "@/lib/get-session";
import { turnstileKey } from "@/lib/turnstile";
import { operator, operatorUrl } from "@/lib/legal";
import styles from "./landing.module.css";

export const metadata = {
  title: "Visual accessibility testing for web pages",
  description:
    "Scan a web page with Beacon, see accessibility issues pinned to a screenshot, and check your fixes with a new scan.",
};

const footer: [string, [string, string][]][] = [
  [
    "Product",
    [
      ["Sample report", "#demo"],
      ["How it works", "#how"],
      ["Questions", "#faq"],
    ],
  ],
  [
    "Account",
    [
      ["Create an account", "/sign-up"],
      ["Sign in", "/sign-in"],
    ],
  ],
  [
    "Learn",
    [
      [
        "WCAG 2.2 overview",
        "https://www.w3.org/WAI/standards-guidelines/wcag/",
      ],
      ["axe-core rules", "https://dequeuniversity.com/rules/axe/"],
      ["Inaccessible sample page", "/demo"],
    ],
  ],
];

const questions = [
  [
    "Do I need an account?",
    "Not for your first scan. You get the full report, and it’s deleted after 24 hours. Create an account to keep it, scan more pages and check your fixes.",
  ],
  [
    "Do I need to install anything?",
    "No. Add a page URL and start a scan. You don’t need to add a script to your site.",
  ],
  [
    "Does Beacon scan my whole site?",
    "Beacon checks the pages you choose. Enter a URL, select paths from the sitemap and scan them together. You can also schedule recurring checks.",
  ],
  [
    "What can it find?",
    "Beacon uses axe-core to check for missing image descriptions, unnamed buttons, unlabeled fields, low text contrast, missing landmarks, invalid ARIA and more.",
  ],
  [
    "Which standard does Beacon test against?",
    "WCAG 2.2 level AA, plus axe-core best-practice rules. Each page is scanned in its light and its dark theme.",
  ],
  [
    "Who can see my scans?",
    "You, and anyone you invite. Reports and captures open only for people in your workspace. Without an account, they open only in the browser you scanned with.",
  ],
  [
    "Does a clean scan mean my page is accessible?",
    "No. Automated rules miss many barriers. Test with a keyboard and a screen reader, and ask people who use assistive technology to try real tasks.",
  ],
];

export default async function Home() {
  const signedIn = !!(await getServerUser());
  const free = signedIn ? null : await getFreeScan();
  const button = (href: string, label: string) => (
    <Button size="lg" asChild>
      <Link href={href}>
        {label} <ArrowRight aria-hidden />
      </Link>
    </Button>
  );
  const action =
    free?.state === "unused" ? (
      <ScanForm siteKey={turnstileKey} />
    ) : free?.state === "report" ? (
      button("/scan/" + free.id, "Open your report")
    ) : signedIn ? (
      button("/overview", "Open Beacon")
    ) : (
      button("/sign-up", "Create an account")
    );

  return (
    <ScreenTransition>
      <div className={styles.landing} id="top" data-screen="">
        <>
          <script dangerouslySetInnerHTML={{ __html: motionScript }} />
          <GlassGround className={styles.ground} />
          <a className="skip-link" href="#main">
            Skip to content
          </a>
          <SiteHeader signedIn={signedIn} />
          <main id="main">
            <section className={styles.hero} aria-labelledby="intro">
              <div className={`${styles.wrap} ${styles.heroStack}`}>
                <h1 id="intro">
                  Find what your page <em>hides from people.</em>
                </h1>
                <p>
                  Beacon opens your page in a real browser and pins each barrier
                  it finds, with the fix.
                </p>
                {action}
              </div>
            </section>

            <ReportTour />

            <div className={styles.wrap}>
              <ul className={styles.facts} aria-label="What each scan runs">
                <li>Real Chromium</li>
                <li>axe-core rules</li>
                <li>WCAG 2.2 AA</li>
                <li>Light and dark mode</li>
              </ul>

            </div>

            <WorkspaceTour />

            <div className={styles.wrap}>
              <section
                id="faq"
                className={styles.split}
                aria-labelledby="faq-title"
              >
                <h2 id="faq-title">Common questions</h2>
                <div className={styles.faq}>
                  {questions.map(([q, a]) => (
                    <details className="surface" key={q}>
                      <summary>
                        {q}
                        <Plus size={18} aria-hidden />
                      </summary>
                      <p>{a}</p>
                    </details>
                  ))}
                </div>
              </section>
            </div>
          </main>
          <footer className={styles.footer}>
            <div className={`${styles.wrap} ${styles.footerInner}`}>
              <div className={styles.final}>
                <h2>Start with one page.</h2>
                {action}
              </div>
              <LensMark className={styles.footerMark} />
              <nav aria-label="Footer" className={styles.footerCols}>
                {footer.map(([title, links]) => (
                  <div key={title}>
                    <h2>{title}</h2>
                    <ul>
                      {links.map(([label, href]) => (
                        <li key={label}>
                          {href.startsWith("http") ? (
                            <a href={href} rel="noreferrer" target="_blank">
                              {label} <ArrowUpRight size={14} aria-hidden />
                              <span className="sr-only">
                                (opens in a new tab)
                              </span>
                            </a>
                          ) : href.startsWith("/") ? (
                            <Link href={href}>{label}</Link>
                          ) : (
                            <a href={href}>{label}</a>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </nav>
              <div className={styles.footerBase}>
                <Brand href="#top" />
                <span>
                  © {new Date().getFullYear()} Beacon, by{" "}
                  <a
                    href={operatorUrl}
                    className="inline-flex min-h-11 items-center text-ink underline underline-offset-4"
                  >
                    {operator}
                  </a>
                </span>
                <LegalLinks />
                <a href="#top" className={styles.toTop}>
                  Back to top <ArrowUp size={16} aria-hidden />
                </a>
              </div>
            </div>
          </footer>
        </>
      </div>
    </ScreenTransition>
  );
}
