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
import { Brand, SevDot } from "@/components/lens";
import { HeroStage } from "@/components/landing/hero-stage";
import { SiteHeader } from "@/components/landing/site-header";
import { getServerUser } from "@/lib/get-session";
import { impactNames, type Impact } from "@/lib/issues";
import styles from "./landing.module.css";

export const metadata = {
  title: "Visual accessibility testing for web pages",
  description:
    "Scan a web page with Beacon, see accessibility issues pinned to a screenshot, and check your fixes with a new scan.",
};

const scale: { impact: Impact; text: string }[] = [
  {
    impact: "CRITICAL",
    text: "A barrier can stop someone from completing a task.",
  },
  {
    impact: "SERIOUS",
    text: "The task is possible, but requires significant effort.",
  },
  {
    impact: "MODERATE",
    text: "A barrier slows people down or obscures some content.",
  },
  {
    impact: "MINOR",
    text: "A small change can make the page easier to navigate.",
  },
];

const steps = [
  [
    "Scan a page",
    "Add a URL. Beacon opens the page in Chromium, takes a full-page screenshot and runs axe-core checks.",
  ],
  [
    "Inspect a finding",
    "Select a pin to see the affected HTML, why it matters and what to change in your code.",
  ],
  [
    "Verify your fix",
    "Deploy the change and select Verify fix. Compare the new scan with earlier reports in your scan history.",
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
        <a className="skip-link" href="#main">
          Skip to content
        </a>
        <SiteHeader signedIn={signedIn} />
        <main id="main">
          <section className={styles.hero} aria-labelledby="intro">
            <div className={styles.wrap}>
              <h1 id="intro">
                Find accessibility issues
                <br /> right on your page.
              </h1>
              <p>
                Beacon pins issues to a screenshot of your site, shows you the
                code behind each one, and helps you verify the fix.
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
          </section>

          <div className={styles.wrap}>
            <HeroStage />

            <section
              id="how"
              className={styles.section}
              aria-labelledby="how-title"
            >
              <h2 id="how-title">How Beacon works</h2>
              <ol className={styles.steps}>
                {steps.map(([title, text], i) => (
                  <li key={title}>
                    <h3>
                      <span className="mono">{i + 1}</span>
                      {title}
                    </h3>
                    <p>{text}</p>
                  </li>
                ))}
              </ol>
            </section>

            <section
              id="severity"
              className={styles.split}
              aria-labelledby="sev-title"
            >
              <div>
                <h2 id="sev-title">What to fix first</h2>
                <p>
                  Beacon ranks findings by their impact on people using your
                  page. Each pin matches a severity in the report.
                </p>
              </div>
              <ul className={styles.scale}>
                {scale.map(({ impact, text }) => (
                  <li key={impact}>
                    <b>
                      <SevDot impact={impact} />
                      {impactNames[impact]}
                    </b>
                    <p>{text}</p>
                  </li>
                ))}
              </ul>
            </section>

            <section
              id="faq"
              className={styles.split}
              aria-labelledby="faq-title"
            >
              <h2 id="faq-title">Common questions</h2>
              <div className={styles.faq}>
                {questions.map(([q, a]) => (
                  <details key={q} className="surface">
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
            <div className={styles.footerBase}>
              <Brand href="#top" />
              <span>© {new Date().getFullYear()} Beacon</span>
              <nav aria-label="Footer" className={styles.footerLinks}>
                <a href="#how">How it works</a>
                <a href="#faq">FAQ</a>
                <Link href="/demo">
                  Sample page <ArrowUpRight size={15} aria-hidden />
                </Link>
                <a href="#top">
                  Back to top <ArrowUp size={16} aria-hidden />
                </a>
              </nav>
            </div>
          </div>
        </footer>
      </div>
    </ScreenTransition>
  );
}
