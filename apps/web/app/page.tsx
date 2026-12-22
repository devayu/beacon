import { ScreenTransition } from "@/components/screen-transition";
import Link from "next/link";
import {
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  CirclePlay,
  Plus,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Brand, LensMark } from "@/components/lens";
import { Features } from "@/components/landing/features";
import { Checks, Severity, Steps } from "@/components/landing/sections";
import { GlassGround } from "@/components/landing/glass-ground";
import { HeroStage } from "@/components/landing/hero-stage";
import { SiteHeader } from "@/components/landing/site-header";
import { getServerUser } from "@/lib/get-session";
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
      ["Features", "#features"],
      ["How it works", "#how"],
      ["What it checks", "#checks"],
      ["Sample report", "#demo"],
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
    "Do I need to install anything?",
    "No. Add a page URL and start a scan. You don’t need to add a script to your site.",
  ],
  [
    "Does Beacon scan my whole site?",
    "Beacon checks the pages you choose. Enter a URL, select paths from the sitemap and scan them together. You can also schedule recurring checks.",
  ],
  [
    "What can it find?",
    "Beacon uses axe-core to check for missing image descriptions, unnamed buttons, unlabeled fields, low text contrast, missing landmarks and more.",
  ],
  [
    "Which standard does Beacon test against?",
    "WCAG 2.2 level AA, plus axe-core best-practice rules. Each page is scanned in its light and its dark theme.",
  ],
  [
    "Who can see my scans?",
    "Only you. Captures and reports are served only to the account that owns the project.",
  ],
  [
    "Does a clean scan mean my page is accessible?",
    "No. Automated rules miss many barriers. Test with a keyboard and a screen reader, and ask people who use assistive technology to try real tasks.",
  ],
];

export default async function Home() {
  const signedIn = !!(await getServerUser());
  const start = signedIn ? "/routes" : "/sign-up";
  const action = (
    <Button size="lg" asChild>
      <Link href={start}>
        {signedIn ? "Open Beacon" : "Scan your first page"}{" "}
        <ArrowRight aria-hidden />
      </Link>
    </Button>
  );

  return (
    <ScreenTransition>
      <div className={styles.landing} id="top" data-screen="">
        <>
          <GlassGround className={styles.ground} />
          <a className="skip-link" href="#main">
            Skip to content
          </a>
          <SiteHeader signedIn={signedIn} />
          <main id="main">
            <section className={styles.hero} aria-labelledby="intro">
              <div className={`${styles.wrap} ${styles.heroGrid}`}>
                <h1 id="intro">
                  Find what your page <em>hides from people.</em>
                </h1>
                <div className={styles.heroSide}>
                  <p>
                    Beacon opens your page in a real browser and finds the
                    barriers you can’t see: images with no description, buttons
                    with no name, text too faint to read. Each one is pinned
                    where it happens, with the fix.
                  </p>
                  <div className={styles.ctas}>
                    {action}
                    <Button size="lg" variant="secondary" asChild>
                      <a href="#demo">
                        <CirclePlay aria-hidden /> Try the demo
                      </a>
                    </Button>
                  </div>
                </div>
              </div>
            </section>

            <div className={styles.wrap}>
              <div className={styles.heroStage}>
                <HeroStage />
              </div>
              <ul className={styles.facts} aria-label="What each scan runs">
                <li>Real Chromium</li>
                <li>axe-core rules</li>
                <li>WCAG 2.2 AA</li>
                <li>Light and dark mode</li>
              </ul>

              <section
                id="why"
                className={styles.why}
                aria-labelledby="why-title"
              >
                <h2 id="why-title">
                  Most barriers are invisible to the people who build them.
                </h2>
                <p className={styles.whyNote}>
                  An image with no description, a button with no name, text that
                  fades into its background. You rarely notice them. Someone
                  using a screen reader or a keyboard meets them on every visit.
                  Beacon brings each one into the light.
                </p>
              </section>

              <section
                id="features"
                className={styles.section}
                aria-labelledby="features-title"
              >
                <h2 id="features-title">From finding to fixed</h2>
                <p className={styles.lead}>
                  Beacon covers the whole loop: find the barriers on a page, fix
                  the worst first, and check they stay fixed.
                </p>
                <Features />
              </section>

              <section
                id="how"
                className={styles.section}
                aria-labelledby="how-title"
              >
                <header className={styles.head}>
                  <h2 id="how-title">How Beacon works</h2>
                  <p>Three steps, from a URL to a verified fix.</p>
                </header>
                <Steps />
              </section>

              <section
                id="checks"
                className={styles.section}
                aria-labelledby="checks-title"
              >
                <header className={styles.head}>
                  <h2 id="checks-title">What Beacon checks</h2>
                  <p>
                    The axe-core rules for WCAG 2.2 AA, on every scan. They find
                    part of what people run into, so test with a keyboard and
                    screen reader too.
                  </p>
                </header>
                <Checks />
              </section>

              <section
                id="severity"
                className={styles.section}
                aria-labelledby="sev-title"
              >
                <header className={styles.head}>
                  <h2 id="sev-title">What to fix first</h2>
                  <p>
                    Every finding is ranked by its impact on people. Each pin in
                    a report carries its severity.
                  </p>
                </header>
                <Severity />
              </section>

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
                <p>Paste a URL. Nothing to install on your site.</p>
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
                <span>© {new Date().getFullYear()} Beacon</span>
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
