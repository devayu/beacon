# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Beacon primarily serves developers finding and fixing accessibility issues on web pages. They need to identify the affected element, understand what to change in their code, and verify the fix with another scan.

## Product Purpose

Beacon connects an automated accessibility finding to the page where it occurred. Success means a developer can locate the problem, make a change, and check whether the same finding still appears on the same route.

## Positioning

A report pairs screenshots of the rendered page with findings from axe-core. Developers can move from a highlighted element to its HTML, the rule explanation, remediation guidance, and supporting documentation.

## Operating Context

Developers register a page URL as a route, run a scan, review the report, and return after changing their site. The overview and Issues use the latest completed scan for each route. History lets developers reopen earlier reports for comparison.

## Capabilities and Constraints

- Playwright renders the page for automated checks. Each route represents one page URL.
- Developers select pages from a sitemap or enter a page directly. Each account has a separate project per site. Scans run on demand and can repeat daily, weekly, or monthly in UTC when monitoring is enabled.
- Reports group findings by impact. Prioritization can use local scoring when AI credentials are unavailable.
- A scan describes the page state at the time of the run. Automated checks alone cannot establish accessibility compliance.

## Brand Commitments

Use the lighthouse as a small, recognizable brand mark. Keep the focus on a working example before sign-up and on the scan evidence inside the workspace. Developers should be able to pick a finding from a compact list and inspect its HTML and fix in a dedicated pane.

## Evidence on Hand

- `components/home-client.tsx` contains the illustrative report on the landing page.
- `app/demo/page.tsx` is a test page with deliberate accessibility issues for running a scan.
- `public/coast/` and `components/beacon-icon.tsx` contain the coastal artwork and Beacon mark.

## Product Principles

1. Show the affected element in context so developers can find it in their code.
2. Explain why the issue matters and what the developer can change.
3. Make it easy to scan the same route again and distinguish current findings from historical results.
4. Be clear about what the scan checked and what still needs human review.

## Accessibility & Inclusion

Keep navigation and report controls usable by keyboard, with visible focus and meaningful labels. Convey impact and scan status in text as well as color. Preserve reduced motion preferences and legibility in both themes. Include manual keyboard and assistive technology review alongside automated checks.
