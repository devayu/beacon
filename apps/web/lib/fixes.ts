// Local scans can return the rule title as the entire recommendation.
export const fixes = new Map([
  [
    "button-name",
    "Add visible text inside the button. If it only contains an icon, use aria-label to describe the action.",
  ],
  [
    "label",
    "Give the field a unique id and set the matching label’s for attribute to that id.",
  ],
  [
    "image-alt",
    'Describe the information the image conveys in its alt attribute. For a purely decorative image, use alt="".',
  ],
  [
    "link-name",
    "Use link text that describes the destination. For an icon-only link, give the link an accessible name.",
  ],
  [
    "color-contrast",
    "Adjust the text or background color until the contrast ratio meets the threshold shown for this element.",
  ],
  [
    "target-size",
    "Increase the interactive area or add space between adjacent controls so they’re easier to select.",
  ],
  [
    "page-has-heading-one",
    "Mark up the page’s main title as an h1 so screen reader users can navigate to it.",
  ],
  [
    "html-has-lang",
    "Set the lang attribute on the html element to match the page’s primary language.",
  ],
  [
    "document-title",
    "Add a title element in the document head that identifies the page and site.",
  ],
  [
    "region",
    "Place the content inside an appropriate landmark, such as main or nav.",
  ],
]);
