/**
 * translate="no" for an element whose text names Gemini Nano, so page translation never renames the model
 * (P43). It goes on the element that holds the whole phrase: the UI is English-only (hackathon rule), and
 * keeping the text in one node keeps it readable to tests and assistive tech alike.
 */
export function nanoProps(text: string): { translate?: "no" } {
  return text.includes("Gemini Nano") ? { translate: "no" } : {};
}
