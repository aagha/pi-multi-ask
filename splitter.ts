// Deterministic question splitter. A unit is text ending in a top-level `?`.
// A `?` inside a URL, a quoted string, or a code block (fenced or 4-space indented)
// is not a split point. A blank-line-separated preamble or trailing line (like
// "reloaded") is dropped, not joined to a question. A multi-line question (no
// blank line between its parts) stays one unit.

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

// Start of the paragraph (after the last blank line) containing `mark`, so a
// standalone preamble line before the first question is not joined to it.
function paragraphStart(text: string, mark: number): number {
  const before = text.slice(0, mark);
  const re = /\n[ \t]*\n/g;
  let end = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(before)) !== null) end = m.index + m[0].length;
  return end;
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
  for (let i = 0; i < marks.length; i++) {
    // A unit ends at its `?`. The first unit starts at its paragraph (dropping a
    // blank-line-separated preamble); later units start right after the previous `?`.
    const start = i === 0 ? paragraphStart(text, marks[0]) : marks[i - 1] + 1;
    const unit = text.slice(start, marks[i] + 1).trim();
    if (hasContent(unit)) units.push(unit);
  }
  return units;
}
