# apps/web: rules for agents and contributors

Beacon's UI follows the **Lens** design system. Read `DESIGN.md` before you build or restyle any UI. These rules are not optional, and `pnpm lint` fails when they break (`scripts/check-design.mjs`).

## Where things are
- Tokens: `app/styles/tokens.css` (the source of truth; add a token there before you reuse a value)
- CSS primitives: `app/styles/primitives.css`
- Tailwind names: `app/globals.css` → `bg-surface-1…5`, `text-ink…ink-4`, `text-critical|serious|moderate|minor|ok`, `font-display|sans|mono`, `rounded-sm…2xl`
- React primitives: `@/components/lens` (`SevDot`, `SevTag`, `SevDots`, `Segmented`, `Kbd`, `Brand`, `LensMark`)
- Buttons: `@/components/ui/button` (`default` = the one primary per view, `secondary`, `ghost`)
- Scanning: `useRouteScan` / `ScanControl` / `ScanButton` in `components/dashboard/scan-button.tsx`

## Hard rules
1. **Severity colour only on dots, pins, the spotlight, counts, score text and thin bars.** Never gradients, tinted fills or coloured buttons. Severity filter chips are neutral (`.filter-chip`). Always pair colour with the severity name or a number.
2. **No hairlines.** No `border`, `divide-*`, `Separator` or 1px lines. Use surface steps, gaps, `--lift` (raised) and `--well` (inset).
3. **Fills are images.** Apply `--card-fill`, `--raised-fill` and `--selected-fill` with `background:` or `[background-image:var(--x)]`, never `bg-[var(--x)]`.
4. **Three fonts only:** Funnel Display (headings), Funnel Sans (body), Martian Mono at 87.5% width (code, ids, counts). The minimum size is 11.5px.
5. **No raw hex in components.** Use tokens.
6. **Dark only.** No light theme and no theme toggle.
7. **Texture, not flat.** Canvases use `.canvas-texture`. Raised things use `.surface` or `.surface-raised`.
8. **Motion** uses `--ease-out` and the `--dur-*` tokens, on transform and opacity only, with no bounce. Everything must work under reduced motion.
9. **Accessibility is the product.** Use real lists, `aria-current` for selection, visible focus, named icon buttons, alt text on captures, and ≥44px targets on mobile.
10. **Copy** says "page", not "route". Verbs are short: Scan page, Rescan, Verify fix, Add page.

## Before you finish UI work
- `pnpm --filter web lint` (ESLint plus the design checker) and `pnpm --filter web check-types`
- `hush run -- pnpm smoke` from the repo root drives sign-up → add page → scan → Lens. Set `SMOKE_SHOTS=<dir>` to save screenshots.
- `app/demo/` is an intentionally inaccessible fixture, and the Northwind sample in `components/landing/` is deliberately off-system. Don't "fix" either one.
