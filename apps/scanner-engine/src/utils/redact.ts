/** Takes personal details out of text from a page that isn't public. */
export const redactText = (text: string) =>
  text
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, "[email]")
    .replace(/\b(?:\d[ -]?){12,19}\b/g, "[number]");
