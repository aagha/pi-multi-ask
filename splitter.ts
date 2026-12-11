// Deterministic question splitter. Split on every real `?`; a `?` inside a URL,
// a quoted string, or a code block (fenced or 4-space indented) is not a split point.

const SENTINEL = "\u0000";

function mask(text: string): string {
  let s = text;
  // fenced code blocks (``` or ~~~)
  s = s.replace(/^```[\s\S]*?^```/gm, (m) => m.replace(/\?/g, SENTINEL));
  s = s.replace(/^~~~[\s\S]*?^~~~/gm, (m) => m.replace(/\?/g, SENTINEL));
  // indented code lines (4+ spaces or tab)
  s = s.replace(/^( {4,}|\t)[^\n]*/gm, (m) => m.replace(/\?/g, SENTINEL));
  // URLs (no whitespace)
  s = s.replace(/https?:\/\/[^\s]+/g, (m) => m.replace(/\?/g, SENTINEL));
  // quoted strings (straight and curly)
  s = s.replace(/"[^"\n]*"|'[^'\n]*'|“[^”\n]*”|‘[^’\n]*’/g, (m) => m.replace(/\?/g, SENTINEL));
  return s;
}

function hasContent(unit: string): boolean {
  return unit.replace(/[?!.\s]/g, "").length > 0;
}

export function splitQuestions(text: string): string[] {
  const masked = mask(text);
  const marks: number[] = [];
  for (let i = 0; i < masked.length; i++) {
    if (masked[i] === "?") marks.push(i);
  }
  if (marks.length === 0) {
    const t = text.trim();
    return t ? [t] : [];
  }

  const units: string[] = [];
  let start = 0;
  for (let i = 0; i < marks.length; i++) {
    // A non-final terminator ends its unit at the `?`. The final terminator's
    // unit absorbs any trailing text (no further `?` means it joins the last question).
    const end = i === marks.length - 1 ? text.length : marks[i] + 1;
    const unit = text.slice(start, end).trim();
    if (hasContent(unit)) units.push(unit);
    start = marks[i] + 1;
  }
  return units;
}
