#!/usr/bin/env node
// Enforces the Lens design rules from DESIGN.md. Runs as part of `pnpm lint`.
// Fix the code rather than widening the allowlists; if a rule is wrong, change
// DESIGN.md and this file together.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const root = new URL("..", import.meta.url).pathname;
const scan = ["app", "components", "hooks", "lib"];
// Fixtures that are inaccessible or off-system on purpose.
const skip = [/^app\/demo\//, /^components\/landing\/demo\.module\.css$/];

const sev = String.raw`(--sev-[a-z]+|var\(--c\)|#ff5d52|#ff9a45|#f2cd5c|#7ea6ff|#5fd69b)`;
const fills = String.raw`(raised-fill|card-fill|selected-fill|primary-fill|group-fill|grain|dots|top-light)`;

const rules = [
  {
    id: "theme-choice",
    why: "Keep the saved light or dark preference available on every screen.",
    files: /\.tsx$/,
    test: /\bforcedTheme=/,
  },
  {
    id: "no-sev-gradient",
    why: "Severity colour is never a gradient or a tint. Use a solid dot, pin, count or thin bar.",
    files: /\.(css|tsx)$/,
    test: new RegExp(String.raw`(gradient\([^;]*${sev}|color-mix\([^;]*${sev}[^;]*\)[^;]*;?\s*$)`),
    allow: (line) => /box-shadow|0 0 0 \d+px/.test(line), // spotlight halo
  },
  {
    id: "no-sev-fill",
    why: "No tinted severity fills or gradient stops in Tailwind. Use <SevDot>, <SevTag> or .filter-chip.",
    files: /\.tsx$/,
    test: /\b(bg-(critical|serious|moderate|minor|ok)\/\d+|(from|via|to)-(critical|serious|moderate|minor|ok)\b|bg-\[var\(--sev-)/,
  },
  {
    id: "no-gradient-as-color",
    why: "Fill tokens are images. Use [background-image:var(--x)] or background:, not bg-[var(--x)].",
    files: /\.(css|tsx)$/,
    test: new RegExp(String.raw`(bg-\[var\(--${fills}\)\]|background-color:\s*var\(--${fills}\))`),
  },
  {
    id: "no-hairline",
    why: "No hairline borders. Separate with surface steps, gaps, --lift or --well.",
    files: /\.(css|tsx)$/,
    test: /(border(-(top|bottom|left|right|block|inline)(-(start|end))?)?:\s*[0-9.]+px\s+solid|(["'`\s])(border|divide-[xy])(-[trblxy])?(?=["'`\s])|(["'`\s])border-(ink|surface|white|black|\[#)[^\s"'`]*)/,
    allow: (line, file) => file === "app/styles/primitives.css" && /var\(--surface-5\)/.test(line), // spinner track
  },
  {
    id: "no-raw-hex",
    why: "Use a token (bg-surface-3, text-ink-2, var(--…)) instead of a raw hex in components.",
    files: /\.tsx$/,
    test: /\[#[0-9a-fA-F]{3,8}\]|["'`]#[0-9a-fA-F]{6}["'`]/,
    allow: (_line, file) =>
      ["app/layout.tsx", "components/ui/button.tsx", "components/landing/lens-demo.tsx"].includes(file),
  },
  {
    id: "no-off-system-font",
    why: "Fonts come from --font-display, --font-body and --font-code only.",
    files: /\.(css|tsx)$/,
    test: /(font-family:(?!\s*(var\(--font-|inherit)))|\b(Satoshi|Clash|Geist|Inter|Roboto|Poppins)\b/,
    allow: (_line, file) => file === "app/styles/tokens.css",
  },
];

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) yield* walk(full);
    else yield full;
  }
}

let count = 0;
for (const top of scan) {
  for (const full of walk(join(root, top))) {
    const file = relative(root, full);
    if (skip.some((r) => r.test(file))) continue;
    const lines = readFileSync(full, "utf8").split("\n");
    lines.forEach((line, i) => {
      if (/design-check-ignore/.test(lines[i - 1] ?? "")) return;
      for (const rule of rules) {
        if (!rule.files.test(file) || !rule.test.test(line)) continue;
        if (rule.allow?.(line, file)) continue;
        count++;
        console.error(`${file}:${i + 1}  ${rule.id}  ${rule.why}\n    ${line.trim()}`);
      }
    });
  }
}

if (count) {
  console.error(`\n${count} design rule ${count === 1 ? "violation" : "violations"}. See apps/web/DESIGN.md.`);
  process.exit(1);
}
