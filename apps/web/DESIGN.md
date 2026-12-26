---
name: "Beacon Lens"
description: "An accessibility scanner where the captured page is the report: findings are pins on the screenshot, ranked by severity."
colors:
  void: "#060709"
  base: "#0b0c10"
  surface-1: "#101218"
  surface-2: "#171a21"
  surface-3: "#1d2129"
  surface-4: "#252a33"
  surface-5: "#313742"
  field: "#0a0b0f"
  well: "#08090c"
  slate: "#858a92"
  vapor: "#e6e7e9"
  ink: "#e6e7e9"
  ink-2: "#c6c9ce"
  ink-3: "#a3a8b0"
  ink-4: "#959aa2"
  critical: "#ff5d52"
  serious: "#ff9a45"
  moderate: "#f2cd5c"
  minor: "#7ea6ff"
  ok: "#5fd69b"
  on-sev: "#0a0b0e"
  code-tag: "#9ec3ff"
  code-value: "#b9f0d2"
typography:
  hero:
    fontFamily: "Funnel Display, system-ui, sans-serif"
    fontSize: "clamp(44px, 5.8vw, 88px)"
    fontWeight: 600
    lineHeight: 1
    letterSpacing: "-0.035em"
  section:
    fontFamily: "Funnel Display, system-ui, sans-serif"
    fontSize: "clamp(32px, 3.5vw, 48px)"
    fontWeight: 600
    lineHeight: 1.05
  page-title:
    fontFamily: "Funnel Display, system-ui, sans-serif"
    fontSize: "clamp(28px, 3vw, 36px)"
    fontWeight: 600
    lineHeight: 1.1
    letterSpacing: "-0.03em"
  total:
    fontFamily: "Funnel Display, system-ui, sans-serif"
    fontSize: "32px"
    fontWeight: 600
    lineHeight: 1
    letterSpacing: "-0.03em"
  finding-title:
    fontFamily: "Funnel Display, system-ui, sans-serif"
    fontSize: "19px"
    fontWeight: 600
    lineHeight: 1.2
  card-title:
    fontFamily: "Funnel Display, system-ui, sans-serif"
    fontSize: "17px"
    fontWeight: 600
    lineHeight: 1.25
  body:
    fontFamily: "Funnel Sans, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.55
  row:
    fontFamily: "Funnel Sans, system-ui, sans-serif"
    fontSize: "13.5px"
    fontWeight: 500
    lineHeight: 1.35
  meta:
    fontFamily: "Funnel Sans, system-ui, sans-serif"
    fontSize: "12.5px"
    fontWeight: 400
    lineHeight: 1.4
  action:
    fontFamily: "Funnel Sans, system-ui, sans-serif"
    fontSize: "13.5px"
    fontWeight: 600
    lineHeight: 1
  code:
    fontFamily: "Martian Mono, ui-monospace, monospace"
    fontSize: "11.5px"
    fontWeight: 500
    lineHeight: 1.6
    fontStretch: "87.5%"
rounded:
  xs: "3px"
  sm: "5px"
  md: "7px"
  lg: "9px"
  xl: "11px"
  2xl: "14px"
  pill: "999px"
spacing:
  hairline-free-gap: "2px"
  chip: "8px"
  row: "10px"
  card: "18px"
  page: "clamp(20px, 3vw, 44px)"
components:
  button-primary:
    backgroundColor: "linear-gradient(180deg, #f4f5f6, #cfd2d6)"
    textColor: "{colors.base}"
    typography: "{typography.action}"
    rounded: "{rounded.md}"
    height: "38px"
    padding: "0 16px"
  button-secondary:
    backgroundColor: "var(--raised-fill)"
    textColor: "{colors.ink}"
    typography: "{typography.action}"
    rounded: "{rounded.md}"
    height: "38px"
    padding: "0 16px"
  button-ghost:
    textColor: "{colors.ink-3}"
    typography: "{typography.action}"
    rounded: "{rounded.md}"
    height: "38px"
  filter-chip:
    backgroundColor: "{colors.surface-3}"
    textColor: "{colors.ink-2}"
    typography: "{typography.row}"
    rounded: "{rounded.md}"
    height: "32px"
    padding: "0 12px"
  sev-tag:
    backgroundColor: "{colors.surface-1}"
    textColor: "severity hue"
    typography: "{typography.code}"
    rounded: "{rounded.pill}"
    height: "26px"
  lens-pin:
    backgroundColor: "severity hue"
    textColor: "{colors.on-sev}"
    typography: "{typography.code}"
    rounded: "50%"
    size: "24px"
  surface:
    backgroundColor: "var(--card-fill)"
    rounded: "{rounded.xl}"
  well:
    backgroundColor: "{colors.well}"
    rounded: "{rounded.md}"
  field:
    backgroundColor: "{colors.field}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    height: "44px"
---

# Design System: Beacon Lens

This file is the contract for every screen in `apps/web`. Code follows it, and `pnpm lint` enforces the hard rules through `scripts/check-design.mjs`. If a rule is wrong, change this file and the checker in the same commit. Don't add an exception in one place only.

## Overview

**North star: the page is the report.** Beacon captures a page in a real browser, then puts each finding where the user meets it, as a numbered pin on the screenshot. Everything else (lists, counts, schedules) supports that view.

- **Lens** (`/routes/[id]`) is the main screen. The capture is on the left with pins and a spotlight. The Findings button toggles the drawer. Selecting a finding opens its details at full height. All findings returns to the list. Pins shows one marker per finding. Highlighted outlines affected elements on the same image. Use + and − to zoom and the percentage to fit the capture to its width. The selected issue is kept in the URL (`?issue=`), and J/K move between findings.
- **Overview** (`/overview`) is home. It and each website’s Overview answer two questions: how healthy is it, and what do I fix first. One health panel, then what needs attention (left out when nothing does), then one or two short lists. Charts and secondary counts belong in Analytics.
- **Websites** (`/websites`) lists sites with their scores. A website (`/websites/[id]`) has nine sections as one row of tabs. Never put a second menu column beside the navigation. Routes holds the page cards with each page’s most recent capture and severity counts.
- **All issues** and **Scan history** are flat lists that link back into Lens.
- **Analytics**, **Reports**, **Integrations**, **Team**, **Billing** and **Settings** are built from the kit in `components/kit`.
- The **workspace shell** has one navigation column (264px) that collapses to icons (60px), and starts collapsed on a report. From the top: the mark with search and collapse, the workspace switcher, then Workspace and Management links. The account sits alone at the bottom, and its menu holds the theme, keyboard shortcuts and sign-out. Keep the foot to that one row.
- **Websites hang from the Websites link as a tree**: site, then pages, joined by connector lines. Site and page rows are smaller and quieter than menu links, so the nesting is plain. The open website and any workspace with up to three sites start unfolded.

Dark mode uses graphite surfaces and vapor-white text. Light mode uses white surfaces, blue-gray wells and deep ink. Both use the same spacing, typography and elevation. The circular Beacon mark with two beam cuts and the product itself (the sample Lens report) connect the landing and account screens. No illustrations or scenery.

## Colors

All colours live in `app/styles/tokens.css`. Tailwind names map to them in `app/globals.css` (`bg-surface-3`, `text-ink-2`, `text-critical`…).

### Appearance

Dark is the default. The shared `ThemeToggle` changes the root class through `next-themes` and saves the choice under `beacon-theme`. Both palettes live in `tokens.css`. Use semantic tokens for text, surfaces, shadows, code and severity. The palette listed above describes dark mode. In light mode the severity hues darken to keep text readable and numbers on pins become white. Captures keep their original appearance.

### Neutrals (carbon → vapor in dark mode)
`void` is the page. `base` and `surface-1…5` step up in light. Each step is a distinct layer: use a higher step for anything that sits on top. `vapor` is the brightest neutral and is used for the primary button and the brand mark.

### Text
- `ink`: titles and primary text
- `ink-2`: body copy in rows and cards
- `ink-3`: meta and secondary labels
- `ink-4`: the faintest text allowed

All of them pass 4.5:1 on `surface-3`. Don't go dimmer.

### Severity: the only hues
| Token | Hex | Meaning |
|---|---|---|
| `--sev-critical` | #ff5d52 | Blocks the task |
| `--sev-serious` | #ff9a45 | Possible but painful |
| `--sev-moderate` | #f2cd5c | Slows people down |
| `--sev-minor` | #7ea6ff | Structure and polish. Also the focus ring |
| `--ok` | #5fd69b | Clean scan |

**The Severity Rule.** Severity colour may appear only on dots, pins, the spotlight ring, counts, score text and thin bars (≤4px). It is never a gradient, a tinted card or chip fill, or a button background. Filter chips stay neutral (`surface-3`); only the dot and the count carry the hue. Severity is always paired with its name or a number, never colour alone.

To use it, set `data-sev="CRITICAL|SERIOUS|MODERATE|MINOR|OK"` on an element. Any child can then read `var(--c)`.

## Typography

| Role | Font | Use |
|---|---|---|
| Display | **Funnel Display** (`--font-display`, `font-display`) | Headings, totals, page and finding titles |
| Body | **Funnel Sans** (`--font-body`, `font-sans`) | Everything else |
| Code | **Martian Mono** at `font-stretch: 87.5%` (`--font-code`, `.mono`) | Rule ids, selectors, HTML, counts in chips, keys, timestamps |

The fonts are loaded with `next/font` in `app/layout.tsx`. Their variables sit on `<html>` so `:root` tokens can resolve them. Don't add another family.

The scale is the `typography` block above. Body text is 15px. Dense UI is 13.5px for rows and 12.5px for meta. Code is 11.5px, the smallest size allowed. Headings use `text-wrap: balance` and slightly negative tracking.

## Layout

- Shell: `.ws` grid of `.ws-nav` (264px, or 60px collapsed) and content. At ≤1023px the navigation becomes a drawer behind `.ws-mobilebar`.
- Lens: `.lens-page` grid of `1fr 372px` at `100dvh - 16px`. The drawer is 330px at ≤1180px. At ≤1023px it stacks, and the canvas caps at 82dvh.
- Generic pages use `.ws-page` with `.ws-heading` (h1 plus a one-line sub and actions on the right).
- Breakpoints: 1180, 1023, 760, 640, 420.
- Touch targets are ≥44px on mobile (handled globally in `globals.css`).

## Elevation, depth and texture

**The No-Hairline Rule.** No 1px borders, dividers or outlines between areas. Separate areas with surface steps, gaps and shadow. The only exceptions are focus rings and the spinner track.

| Token | What it is | Use |
|---|---|---|
| `--lift` | 1px top inner highlight + tight contact shadow + long soft drop | Anything raised: cards, panels, buttons |
| `--lift-sm` | Highlight + contact shadow | Small controls (chips) |
| `--well` | Inner shadow | Inset areas: code, segmented track, fields, tags |
| `--overlay` | Highlight + big drop | Dialogs, menus, popovers |

Fills are gradients, so apply them as images (`background:` or `[background-image:var(--x)]`). Never use `bg-[var(--x)]`, because Tailwind compiles that to `background-color`.
- `--card-fill`: big surfaces (`.surface`)
- `--raised-fill`: buttons and raised controls (`.surface-raised`)
- `--selected-fill`: the selected row or hover

Texture, so nothing is flat:
- `--grain` fractal noise over the whole page (`body::after`)
- `--dots` 18px dot grid on canvases
- `--top-light` a radial glow from above

Use `.canvas-texture` to combine them. `--horizon` (Carbon Void into Cold Graphite, 180°, stops 38/82) is the marketing ground for the landing footer and the account panel. No illustrations or scenery anywhere; show the product instead.

**The product tells the story (landing).** One pinned tour, then one you control, then the questions and the close. Both tours share `TourStage` (`components/landing/tour-stage.tsx`): a picture of the product that grows from 78% to full size as it scrolls in, with a camera (transform only, 900ms `--ease-in-out`) and a spotlight that move to one part at a time.
- `ReportTour` (`#demo`, on `ScrollTour`): one page and its six findings. It pins, and each 62svh of scroll is a stop. Words on the right; numbers take their severity's colour.
- `WorkspaceTour` (`#how`): the whole site, from sitemap to verified fix. It scrolls like any section. Five steps on the left are buttons; picking one moves the camera and plays its scene. It plays through once by itself (about 25s) when it comes into view, waits while off screen, and stops for good when a step is picked. Play / Pause sits in the toolbar. Numbers are ink, because a step isn't a finding.
- The questions' title stays while they pass, and the footer grows in from 86%.

Rules: **pin the page once, never twice.** A second pinned section makes scrolling feel like work and buries what follows. Growth is a CSS scroll-driven animation; stops are plain transitions that retarget. Every line of copy stays in the document for screen readers. Anything that plays by itself for over 5s needs a visible Pause. **Turn off animations** in the report's toolbar is the switch for the whole landing (`motion-setting.ts`, saved in the browser; `data-motion="off"` on `<html>`): nothing moves, nothing plays by itself, and the report becomes an ordinary section whose numbers switch findings at once. A system that asks for reduced motion gets the same, without the button. In windows under 600px tall, or with no script, the pinned tour becomes a plain list.

**The mark is the lamp; the light is never drawn (landing).** The sample page starts behind reeded glass (`--glass-tint`, `--flute-shade`; `components/landing/demo.module.css`). As the report first comes into view, the header's Beacon mark turns once towards it and back (`--ease-sweep`), the glass clears flute by flute (opacity only, 520ms `--ease-in-out`, 55ms apart), then the pins land. No beams or rays. Outside the tour, nothing on the page reveals on scroll. Reduced motion: no glass, no sweep. No script: the glass clears by itself after 3s.

**Reeded glass means "not ready yet" (app).** `<ReededGlass>` (`components/lens/reeded-glass.tsx`, `.reeded` in `primitives.css`) is the one material for area waiting. Spinners stay only inside buttons and sidebar rows. Skeletons are not glass: `.skeleton` is a plain placeholder shape (`--surface-2`) with the same shimmer passing over it, because glass over bare bars reads as a grid. A loading page (`LoadingPanel`) is one full-width panel with quiet text lines in it, never a stack of solid blocks, and it waits 150ms so quick pages don’t flash. Its states:
- `scan`: a capture under 12px glass while Beacon looks at it again. This covers the report canvas, page-card thumbs and a journey's picture while its step is scanned.
- `frost`: a 2.5px pane over a preview whose scanning is on hold, either a paused scan or paused monitoring.
- `load`: the same glass where nothing has arrived. This covers the empty canvas while scanning and thumbs that have no capture.
- `off`: the glass clears.

**It is one pane, never separate strips.** One blur, one tint, and one soft light (`--glass-light`) crossing the whole pane in 2.4s `--ease-in-out` on repeat, for `scan` and `load`; `frost` is still. The reeds (`--reeds`) are a shallow relief drawn across the pane that starts and ends on the same value, so no edge shows between them. Clearing slides one mask top to bottom over 640ms `--ease-in-out`. The glass is decorative (`aria-hidden`), so a text status always sits beside it. Under reduced motion it holds still and clears at once.

## Shapes

`--r-xs` 3 · `--r-sm` 5 · `--r-md` 7 (controls) · `--r-lg` 9 (groups) · `--r-xl` 11 (surfaces) · `--r-2xl` 14 (stages). Tags are pills. Pins are circles. Use a smaller radius inside a larger surface.

## Components

React primitives live in `components/lens` (import from `@/components/lens`). CSS primitives live in `app/styles/primitives.css`. Prefer them over new one-offs.

| Need | Use |
|---|---|
| Severity indicator | `<SevDot impact>`, `<SevTag impact>` (pill with dot and name), `<SevDots list>` (meta-line dots) |
| Severity filter | `<button className="filter-chip" data-sev aria-pressed>` with `<SevDot/>`, label, `<b>{count}</b>` |
| Two or three exclusive views | `<Segmented>` (sliding `--raised-fill` pill in a `--well` track) |
| Keyboard hint | `<Kbd>` (`.ld-keys` hides it on touch) |
| Brand | `<Brand/>` or `<LensMark/>` |
| Primary action (one per view) | `<Button>`: contrasting neutral fill and text |
| Other actions | `<Button variant="secondary">` (raised) or `"ghost"` |
| Scan / Rescan / Verify fix | `useRouteScan(routeId)` with `<ScanControl>`, or `<ScanButton routeId>` |
| Add a website or pages | `<RegisterRouteForm />`, with `website` to add pages, `compact` for the icon button |
| Page header, panel, figures, score, empty state | `components/kit` (`PageHead`, `Panel`, `Stat`, `Score`, `ScoreRing`, `SevCounts`, `Empty`) |
| Forms, dialogs with one form, one-step actions | `components/kit/form` (`ActionForm`, `FormDialog`, `ActionButton`, `SelectField`). They check the role and show errors in place |
| Card / panel | `.surface`; group inside a panel: `.surface-group`; inset: `.well` |
| Code | `<Markup>`: numbered lines in a well, tags `#9ec3ff`, values `#b9f0d2` |
| Mono text | `.mono`; meta tag: `.tag` |
| Running state | `.spinner` |
| Times | `<ScanTime date short?>` (`now`, `5m`, `2h` in dense rows) |
| Pins / spotlight | `.lens-pin` (`--i` stagger, `aria-current`) and `.lens-spot` in `route-lens.tsx` |

Copy uses the word **page**, not route. The site is a **website**, never a project. The one exception is the Routes section, which the product spec names. Verbs are short and literal: Scan page, Rescan, Verify fix, Add website, Add pages.

### Listening mode (`components/lens/listen*.tsx`, `lib/listening.ts`)

- "Hear this page" replays what the screen reader said. The capture goes dark and each part lights up as it is read. What stays dark was never read out, so never light anything the reader did not say.
- The darkness is the same in both themes. Orange marks are only for text that sounds different from what is on screen.
- One clock (`ReadingPlayer`) drives the light, waveform and caption. It stops drawing when nothing moves.
- Voices: George or Sarah (human, public pages only, George by default), the computer's own, or none. While a human voice speaks, words light up at the exact moment they are said.
- Captions keep time without a voice. A missing or broken voice never stops the reading.
- Reduced motion: the light jumps from place to place, with no travel, rings or word-by-word fill.

## Motion

**Every interactive element gives animated feedback.** Match the size and duration to the action. A press, focus change, or selection gets a subtle response. Panels, navigation, and changes of context can carry more movement to show where content went. Never delay the action to finish an animation.

Use Motion (motion.dev) for coordinated animations, layout changes, and gestures. Use the shared timing tokens and `motionTiming` helper. Keep a visible immediate state for reduced motion, keyboard focus, and browsers without view transitions. Check opening, closing, and repeated interactions.

Tokens: `--ease-out` cubic-bezier(.22,.8,.24,1).

| Token | Duration | Use |
|---|---|---|
| `--dur-press` | 150ms | Press feedback (`scale(.97)`, chips `.95`) |
| `--dur-fast` | 200ms | Colour and hover |
| `--dur-panel` | 280ms | Report panels and canvas |
| `--dur-move` | 350ms | Segmented pill, pin pop, `.rise` entrance |
| `--dur-glide` | 550ms | Spotlight glides between elements |

Rules:
- Animate only `transform`, `opacity` and the spotlight box.
- Nothing bounces.
- Stagger lists by 40–60ms.
- Hover lifts by 1px. Icons get one small gesture, like the rescan arrow rotating.
- Running scans loop. The selected pin pulses twice.
- Keep Routes visible while the report loads so the site and page labels can move into the header. Keep skeletons local to Issues and Scans.
- Screen changes use a short fade with a small vertical movement. Theme changes crossfade. Give controls local feedback while keeping selection, typing, and filtering responsive.
- `prefers-reduced-motion` turns all of it off (`globals.css`).

## Accessibility (non-negotiable for an accessibility product)

- Severity is never shown by colour alone.
- Focus is visible (`--ring`, minor blue).
- Pins are buttons named "{finding}, element n".
- Lists are real `ul`/`li`, and the selected row has `aria-current`.
- Capture images have alt text "Capture of {page}".
- Dialogs trap focus (Radix). Keyboard shortcuts never fire while a dialog is open.

## Do's and Don'ts

### Do
- Use tokens and the Lens primitives. Add a token before adding a second copy of any value.
- Give every raised thing `--lift` and every inset thing `--well`.
- Keep one primary button per view.
- Lead with the capture. Every finding should be one click from its pin.
- Show severity as dot + name, or as a pin with a number.

### Don't
- Don't use coloured gradients, tinted severity fills or coloured buttons.
- Don't use hairline borders, `divide-*`, `border` utilities or shadcn `Separator`.
- Don't use raw hex values in components (allowed only in `layout.tsx` themeColor, `button.tsx` and the landing demo data).
- Don't use fonts other than the three above. Check both light and dark modes when changing the UI.
- Don't use coloured glows on dots, pins or the brand mark.
- Don't use `bg-[var(--*-fill)]`.

## Files

- `app/styles/tokens.css`: tokens (source of truth)
- `app/styles/primitives.css`: CSS primitives and keyframes
- `app/globals.css`: Tailwind theme mapping, base styles, overlays, reduced motion
- `app/(home)/workspace.css`: shell, pages, Lens layout
- `app/(home)/kit.css`: navigation, website sections, lists, figures, forms and reports
- `components/kit/*`: building blocks for workspace screens
- `components/lens/*`: React primitives and the Lens report
- `components/ui/*`: shadcn/Radix, restyled through the token bridge
- `scripts/check-design.mjs`: rule checker (`pnpm --filter web check:design`, also part of `lint`)

Tailwind v4 scans every file for class names. The docs and the checker quote forbidden classes, so `globals.css` excludes them with `@source not`. Add any new file that quotes class names to that list.
