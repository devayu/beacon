import {
  Code2,
  Contrast,
  Heading,
  ImageOff,
  MousePointerClick,
  RotateCw,
  TextCursorInput,
} from "lucide-react";
import { SevDot } from "@/components/lens";
import { impactNames, type Impact } from "@/lib/issues";
import styles from "./sections.module.css";

/* How it works, what it checks and what to fix first. Each item leads with
   something to look at, then one short line. Pictures are decorative
   (aria-hidden); the text carries every fact. */

export function Steps() {
  return (
    <ol className={styles.steps}>
      <li className="surface">
        <div className={styles.shot} aria-hidden="true">
          <span className={styles.url}>northwind.app/signup</span>
          <span className={styles.go}>Scan page</span>
        </div>
        <span className={styles.n}>1</span>
        <h3>Scan a page</h3>
        <p>
          Paste a URL. Beacon opens it in a real browser and runs the checks.
        </p>
      </li>
      <li className="surface">
        <div className={styles.shot} aria-hidden="true">
          <span className={styles.finding}>
            <span className="finding-pin" data-sev="CRITICAL">
              2
            </span>
            Unnamed menu button
          </span>
          <code className="well">aria-label=&quot;Open menu&quot;</code>
        </div>
        <span className={styles.n}>2</span>
        <h3>Inspect a finding</h3>
        <p>Select a pin for the failing markup, why it matters and the fix.</p>
      </li>
      <li className="surface">
        <div className={styles.shot} aria-hidden="true">
          <span className={styles.verify}>
            <RotateCw size={14} /> Verify fix
          </span>
          <span className={styles.finding}>
            <SevDot impact="OK" />
            Fixed in the latest scan
          </span>
        </div>
        <span className={styles.n}>3</span>
        <h3>Verify your fix</h3>
        <p>Ship the change and rescan. Every scan stays in the history.</p>
      </li>
    </ol>
  );
}

const checks = [
  {
    icon: ImageOff,
    name: "Images",
    text: "No text alternative, or one that says nothing.",
    code: '<img src="hero.png">',
  },
  {
    icon: MousePointerClick,
    name: "Names",
    text: "Buttons and links a screen reader can't name.",
    code: "<button><svg/></button>",
  },
  {
    icon: TextCursorInput,
    name: "Forms",
    text: "Fields with no label connected to them.",
    code: '<input type="email">',
  },
  {
    icon: Contrast,
    name: "Contrast",
    text: "Text below 4.5:1, checked in light and dark.",
    code: "Start free trial · 2.6:1",
  },
  {
    icon: Heading,
    name: "Structure",
    text: "Skipped headings and content outside landmarks.",
    code: "<h2> … <h4>",
  },
  {
    icon: Code2,
    name: "ARIA",
    text: "Roles and attributes that are invalid.",
    code: '<div role="buton">',
  },
];

export function Checks() {
  return (
    <ul className={styles.checks}>
      {checks.map(({ icon: Icon, name, text, code }) => (
        <li key={name} className="surface">
          <span className={styles.icon}>
            <Icon size={18} aria-hidden />
          </span>
          <h3>{name}</h3>
          <p>{text}</p>
          <code className="well">{code}</code>
        </li>
      ))}
    </ul>
  );
}

const ladder: { impact: Impact; weight: number; text: string; e: string }[] = [
  {
    impact: "CRITICAL",
    weight: 4,
    text: "Stops someone completing a task.",
    e: "Unnamed menu button",
  },
  {
    impact: "SERIOUS",
    weight: 3,
    text: "Possible, but only with real effort.",
    e: "Unlabeled email field",
  },
  {
    impact: "MODERATE",
    weight: 2,
    text: "Slows people down or hides some content.",
    e: "Links outside a landmark",
  },
  {
    impact: "MINOR",
    weight: 1,
    text: "A small change makes the page easier to use.",
    e: "Skipped heading level",
  },
];

export function Severity() {
  return (
    <ol className={styles.ladder}>
      {ladder.map(({ impact, weight, text, e }) => (
        <li key={impact} data-sev={impact}>
          <span className={styles.weight} aria-hidden="true">
            {[1, 2, 3, 4].map((i) => (
              <i key={i} data-on={i <= weight || undefined} />
            ))}
          </span>
          <b>
            <SevDot impact={impact} />
            {impactNames[impact]}
          </b>
          <p>{text}</p>
          <span className={styles.example}>
            <span className="sr-only">For example: </span>
            {e}
          </span>
        </li>
      ))}
    </ol>
  );
}
