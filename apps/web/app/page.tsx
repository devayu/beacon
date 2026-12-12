import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Brand, SevDot } from "@/components/lens";
import { HeroStage } from "@/components/landing/hero-stage";
import { SiteHeader } from "@/components/landing/site-header";
import { getServerUser } from "@/lib/get-session";
import { impactNames, type Impact } from "@/lib/issues";
import styles from "./landing.module.css";

export const metadata = {
  title: "See accessibility problems where users hit them",
  description:
    "Beacon captures your page in a real browser, pins every accessibility barrier to the element that causes it and shows the fix.",
};

const scale: { impact: Impact; text: string; w: string }[] = [
  { impact: "CRITICAL", text: "Blocks the task. Someone can’t sign up, pay or get around.", w: "100%" },
  { impact: "SERIOUS", text: "Possible but painful. Plan it into this sprint.", w: "76%" },
  { impact: "MODERATE", text: "Slows people down or hides content from some tools.", w: "52%" },
  { impact: "MINOR", text: "Structure and polish. Batch these together.", w: "30%" },
];

const steps = [
  ["Capture", "Beacon opens the URL in Chromium, waits for it to render and takes a full-page capture."],
  ["Pin", "Every axe-core violation is pinned to the element that causes it and ranked by impact."],
  ["Verify", "Ship the change, press Verify fix and Beacon rescans. Fixed pins drop off the page."],
];

const questions = [
  ["Do I need to install anything?", "No. Add a page URL and start a scan. Nothing runs on your site."],
  ["Does Beacon scan my whole site?", "Each scan checks one URL. Add the pages that matter as separate pages, such as sign-up, pricing and checkout."],
  ["What can it find?", "Beacon runs the axe-core rules: missing image descriptions, unnamed buttons, unlabeled fields, low text contrast, missing landmarks and more."],
  ["Does a clean scan mean my page is accessible?", "No. Automated rules miss many barriers. Test with a keyboard, a screen reader and real tasks with people who use assistive technology."],
];

export default async function Home() {
  const signedIn = !!(await getServerUser());
  const start = signedIn ? "/routes" : "/sign-up";
  return (
    <div className={styles.landing}>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <SiteHeader signedIn={signedIn} />
      <main id="main">
        <section className={`${styles.hero} ${styles.wrap}`} aria-labelledby="intro">
          <div className={styles.intro}>
            <h1 id="intro">See the problem where your users hit it.</h1>
            <p>
              Beacon captures your page in a real browser, pins every accessibility
              barrier to the element that causes it, and hands you the change that
              removes the pin.
            </p>
            <div className={styles.ctas}>
              <Button size="lg" asChild>
                <Link href={start}>
                  {signedIn ? "Open Beacon" : "Scan your first page"} <ArrowRight />
                </Link>
              </Button>
              <Button size="lg" variant="secondary" asChild>
                <Link href="/demo">Try the sample page</Link>
              </Button>
            </div>
            <ul className={styles.proof}>
              <li>axe-core rules</li>
              <li>Real Chromium capture</li>
              <li>Ranked by impact</li>
            </ul>
          </div>
          <HeroStage />
        </section>

        <section id="severity" className={`${styles.wrap} ${styles.section}`} aria-labelledby="sev-title">
          <h2 id="sev-title">Four colours, one meaning</h2>
          <p className={styles.sub}>
            Severity is the only colour in Beacon. A red pin always means someone is
            blocked.
          </p>
          <div className={styles.scale}>
            {scale.map((s) => (
              <div key={s.impact} className="surface" data-sev={s.impact}>
                <b>
                  <SevDot impact={s.impact} />
                  {impactNames[s.impact]}
                </b>
                <p>{s.text}</p>
                <span className={styles.meter}>
                  <i style={{ width: s.w }} />
                </span>
              </div>
            ))}
          </div>
        </section>

        <section id="how" className={`${styles.wrap} ${styles.section}`} aria-labelledby="how-title">
          <h2 id="how-title">Find it, fix it, prove it</h2>
          <ol className={styles.steps}>
            {steps.map(([title, text], i) => (
              <li key={title} className="surface">
                <span className={styles.stepNo}>{i + 1}</span>
                <h3>{title}</h3>
                <p>{text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section id="faq" className={`${styles.wrap} ${styles.section}`} aria-labelledby="faq-title">
          <h2 id="faq-title">Questions</h2>
          <div className={styles.faq}>
            {questions.map(([q, a]) => (
              <details key={q} className="surface">
                <summary>{q}</summary>
                <p>{a}</p>
              </details>
            ))}
          </div>
        </section>

        <section className={`${styles.wrap} ${styles.final}`}>
          <div className={styles.finalCard}>
            <h2>Point Beacon at a page.</h2>
            <p>Add a URL, run the scan, and start with the red pins.</p>
            <Button size="lg" asChild>
              <Link href={start}>
                {signedIn ? "Open Beacon" : "Get started"} <ArrowRight />
              </Link>
            </Button>
          </div>
        </section>
      </main>
      <footer className={`${styles.wrap} ${styles.footer}`}>
        <Brand />
        <span>Built on axe-core and Playwright.</span>
      </footer>
    </div>
  );
}
