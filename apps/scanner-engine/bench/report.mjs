// Scores the last bench/run.mjs. "Caught" means Beacon reported this fault, not
// just anything on the page. "To check" means it only asked a person to look.
//   node bench/report.mjs [--misses]
import { existsSync, readFileSync } from "node:fs";

const read = (name) => {
  const file = new URL(`../.bench-cache/${name}.json`, import.meta.url);
  return existsSync(file) ? JSON.parse(readFileSync(file)) : [];
};
// What can find each fault: a rule on the page's code, real key presses, what a
// screen reader would say, the page under stress, or judging what it means.
const kinds = ["rules", "keyboard", "screen reader", "stress", "judgement"];

// The government's faults that break WCAG 2.2 A or AA, or an axe best practice.
// After "=", the axe rules that would name the fault. The rest of its 142 pages
// are style advice, AAA, or problems browsers no longer have.
const gds = {
  rules: `Image button has no alt attribute=input-image-alt|Empty alt attribute on image button=input-image-alt|Empty button=button-name|Small text does not have a contrast ratio of at least 4.5:1 so does not meet AA=color-contrast|Large text does not have a contrast ratio of at least 3:1 so does not meet AA=color-contrast|Errors identified with a poor colour contrast=color-contrast|Labels missing when they would look clumsy for some form controls=label|Form element has no label=label|Label element with for= attribute but not matching id= attribute of form control=label|Empty label found=label|Missing labels in checkboxes=label|Two unique labels, but identical for= attributes=form-field-multiple-labels|iframe is missing a title attribute=frame-title|Empty heading=empty-heading|Missing H1=page-has-heading-one|Headings not structured in a hierarchical manner=heading-order|Invalid ARIA role names=aria-roles|Image with no alt attribute=image-alt|Image with presentation role has non-empty alt=aria-allowed-role,presentation-role-conflict|Tabindex greater than 0=tabindex|html element has an empty lang attribute=html-has-lang|html element is missing a lang attribute=html-has-lang|html element has an invalid value in the lang attribute=html-lang-valid|lang attribute used to identify change of language, but with invalid value=valid-lang|Image link with no alternative text=link-name|Blank link text=link-name|Image link alt text repeats text in the link=image-redundant-alt|LI element with no parent=listitem|DT or DD elements that are not contained within a DL element=dlitem|Improperly nested lists=list|Inadequately-sized clickable targets found=target-size|Empty page title=document-title|Missing page title=document-title|Table has an empty table header=empty-table-header|Table that only has TH elements in it=th-has-data-cells|Blink element found=blink|Marquee element found=marquee|Identifying links by colour alone=link-in-text-block`,
  keyboard: `Focus not visible|Keyboard focus is not indicated visually|Alert shows for a short time|Lightbox - close button doesn't receive focus|Lightbox - ESC key doesn't close the lightbox|Lightbox - focus is not moved immediately to lightbox|Lightbox - focus is not retained within the lightbox|Focus order in wrong order|Keyboard focus assigned to a non focusable element using tabindex=0=focus-order-semantics|Concertina items don't get keyboard focus|Keyboard trap|Dropdown navigation - only the top level items receive focus|Link with a role=button does not work with space bar|Tooltips don't receive keyboard focus|Fake button is not keyboard accessible|Form control that changes context without warning`,
  "screen reader": `Content is not in correct reading order in source code|Non-decorative content inserted using CSS|visibility:hidden used to visually hide content when it should be available to screenreader|display:none used to visually hide content when it should be available to screenreader|Group of radio buttons not enclosed in a fieldset|Group of check boxes not enclosed in a fieldset|Fieldset without a legend|Empty legend|Field hint not associated with input|Placeholder no label=label,label-title-only|Text formatting used instead of an actual heading=p-as-heading|List not marked up as a list|Table has no table headings=td-has-header`,
  stress: `Wide page forces users to scroll horizontally|Content is not readable and functional when text is increased|Page zoom - boxes that don't expand with the text|A distraction is present, an animated gif|Flashing content doesn't have warning`,
  judgement: `Uninformative alt attribute value on image button|Colour alone is used to convey content|Content identified by location|Content is not organised into well-defined groups or chunks, using headings, lists, and other visual mechanisms|Errors identified by colour only|Error messages - no suggestion for corrections given, e.g. required format|Errors are not identified|Non-unique field label found|iframe title attribute does not describe the content or purpose of the iframe|Image has empty alt and non-empty title|Background image that conveys information does not have a text alternative|Image that conveys information has an empty alt attribute|Image that conveys information has inappropriate alt text|Image alt attribute contains image file name|Image with partial text alternative|html element has lang attribute set to wrong language|lang attribute used to identify change of language, but with wrong language|lang attribute not used to identify change of language|Text language changed without required change in direction|Text language is in the wrong direction|Uninformative link text|Non-specific link text|Links to a sound file, no transcript|Link to a multimedia file, no transcript|Link not clearly identifiable and distinguishable from surrounding text|Link contains only a full stop|Links with the same text go to different pages|Embedded video file is missing text alternative=video-caption|Embedded audio file is missing text alternative=audio-caption|Inappropriate page title`,
};
const gdsFaults = new Map(Object.entries(gds).flatMap(([kind, list]) => list.split("|").map((line) => {
  // Titles contain "=" too, so the rules are what follows the last one, when they look like rules.
  const [, title, rules] = /^(.*)=([a-z-]+(?:,[a-z-]+)*)$/.exec(line) ?? [, line, ""];
  return [title, { kind, rules: rules.split(",") }];
})));
// For W3C pages, by criterion. Anything not listed is a rule on the code.
const byCriterion = {
  keyboard: "2.1.1 2.1.2 2.1.4 2.4.7 2.4.1", "screen reader": "1.3.1 1.3.2", stress: "1.4.4 1.4.10 1.4.12 1.4.2 2.2.2 2.5.4",
  judgement: "1.1.1 1.2.1 1.2.2 1.2.3 1.2.5 1.3.3 1.4.5 2.4.2 2.4.4 2.4.6 3.1.1 3.1.2 3.3.1",
};
const kindOf = (criterion) => kinds.find((kind) => byCriterion[kind]?.split(" ").includes(criterion)) ?? "rules";

const suites = {
  "W3C": read("w3c").map((test) => ({ ...test, hit: (list) => list.some((v) => v.sc.some((sc) => test.sc.includes(sc))) })),
  "UK government": read("gds").flatMap((test) => {
    const fault = gdsFaults.get(test.title);
    gdsFaults.delete(test.title);
    return fault ? [{ ...test, group: fault.kind, hit: (list) => list.some((v) => fault.rules.includes(v.id)) }] : [];
  }),
  "Beacon's own": read("own").map((test) => ({ ...test, hit: (list) => list.some((v) => v.sc.some((sc) => test.sc.includes(sc))) })),
};
if (read("gds").length && gdsFaults.size) throw new Error("Not in tests.json: " + [...gdsFaults.keys()].join(" | "));

const percent = (part, all) => (all ? Math.round((100 * part) / all) + "%" : "-");
for (const [name, tests] of Object.entries(suites)) {
  if (!tests.length) continue;
  const scanned = tests.filter((test) => !test.error);
  const faulty = scanned.filter((test) => test.faulty).map((test) => ({
    ...test, result: test.hit(test.found) ? "caught" : test.hit(test.check) ? "check" : "missed",
  }));
  // Every W3C rule Beacon already covers in full counts as "rules".
  if (name === "W3C") {
    const covered = new Set(faulty.map((t) => t.title));
    for (const test of faulty) if (test.result === "missed") covered.delete(test.title);
    for (const test of faulty) test.group = covered.has(test.title) ? "rules" : kindOf(test.sc[0]);
  }
  const fixed = scanned.filter((test) => !test.faulty);
  const alarms = fixed.filter((test) => test.hit(test.found));
  const count = (list, result) => list.filter((test) => test.result === result).length;
  console.log(`\n${name}: caught ${count(faulty, "caught")} of ${faulty.length} (${percent(count(faulty, "caught"), faulty.length)}), to check ${count(faulty, "check")}, missed ${count(faulty, "missed")}. ` +
    (fixed.length ? `Wrongly reported ${alarms.length} of ${fixed.length} pages without the fault.` : "") + (tests.length - scanned.length ? ` Not scanned: ${tests.length - scanned.length}.` : ""));
  console.table(Object.fromEntries(kinds.map((kind) => {
    const list = faulty.filter((test) => test.group === kind);
    return [kind, { faults: list.length, caught: count(list, "caught"), "to check": count(list, "check"), missed: count(list, "missed") }];
  })));
  if (process.argv.includes("--misses"))
    for (const kind of kinds) for (const title of new Set(faulty.filter((t) => t.group === kind && t.result === "missed").map((t) => t.title))) console.log(`  ${kind}: ${title}`);
}
