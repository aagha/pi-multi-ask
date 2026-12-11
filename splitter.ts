// Deterministic question splitter. A unit is text ending in a top-level `?`.
// A `?` inside a URL, a quoted string, or a fenced code block is not a split
// point. A blank-line-separated preamble or trailing line (like "reloaded") is
// dropped, not joined to a question. A multi-line question (no blank line
// between its parts) stays one unit.

const SENTINEL = "\u0000";

function mask(text: string): string {
  let s = text;
  // fenced code blocks (``` or ~~~)
  s = s.replace(/^```[\s\S]*?^```/gm, (m) => m.replace(/\?/g, SENTINEL));
  s = s.replace(/^~~~[\s\S]*?^~~~/gm, (m) => m.replace(/\?/g, SENTINEL));
  // URLs (no whitespace)
  s = s.replace(/https?:\/\/[^\s]+/g, (m) => m.replace(/\?/g, SENTINEL));
  // quoted strings (straight and curly)
  s = s.replace(/"[^"\n]*"|'[^'\n]*'|“[^”\n]*”|‘[^’\n]*’/g, (m) => m.replace(/\?/g, SENTINEL));
  return s;
}

function hasContent(unit: string): boolean {
  return unit.replace(/[?!.\s]/g, "").length > 0;
}

// Normalize an extracted question: strip card border chars copied from the
// rendered card, drop a leading "qN:" / "qN ·" prefix (the card header already
// shows the id), and collapse horizontal whitespace. Newlines are preserved so
// a multi-line question stays intact.
function cleanQuestion(s: string): string {
  return s
    .replace(/[│─╭╮╰╯]/g, " ")
    .replace(/^\s*q\d+\s*[:.)·-]\s*/i, "")
    .replace(/[ \t]+/g, " ")
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => !/^(```|~~~)/.test(l))
    .join("\n")
    .trim();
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

// A leading escape marker means "don't split this message". Returns the text
// with the marker stripped, or null when the message has no escape marker.
export function stripEscapeMarker(text: string): string | null {
  const trimmed = text.trimStart();
  const m = trimmed.match(/^[!|]|^>+/);
  if (!m) return null;
  return trimmed.slice(m[0].length).trimStart();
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
    const unit = cleanQuestion(text.slice(start, marks[i] + 1));
    if (hasContent(unit)) units.push(unit);
  }
  return units;
}
