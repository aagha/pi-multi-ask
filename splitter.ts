// Deterministic question splitter. Each blank-line-separated paragraph is one
// ask; a paragraph containing top-level `?` marks splits at each mark (a `?`
// inside a URL or a quoted string is not a split point, and blockquote `>`
// paragraphs are context, never asks). A `?`-less paragraph is one whole unit,
// and any text after the last mark becomes its own unit, so an ask with no `?`
// is never silently dropped. Fenced and stray ``` / ~~~ lines are dropped, not
// treated as code, so a message pasted inside a fence still splits. A
// multi-line question (no blank line between its parts) stays one unit.

const SENTINEL = "\u0000";

function mask(text: string): string {
  let s = text;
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

// Split the message into blank-line-separated paragraphs with their offsets.
function paragraphs(text: string): { start: number; end: number }[] {
  const re = /\n[ \t]*\n/g;
  const out: { start: number; end: number }[] = [];
  let start = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    out.push({ start, end: m.index });
    start = m.index + m[0].length;
  }
  out.push({ start, end: text.length });
  return out;
}

// A paragraph whose every non-blank line is a markdown blockquote is context
// (quoted text), never an ask.
function isBlockquote(para: string): boolean {
  const lines = para.split("\n").filter((l) => l.trim().length > 0);
  return lines.length > 0 && lines.every((l) => /^\s*>/.test(l));
}

// A leading escape marker means "don't split this message". Returns the text
// with the marker stripped, or null when the message has no escape marker.
// `!` and `|` only: a leading `>` is a blockquote, not an escape.
export function stripEscapeMarker(text: string): string | null {
  const trimmed = text.trimStart();
  const m = trimmed.match(/^[!|]/);
  if (!m) return null;
  return trimmed.slice(m[0].length).trimStart();
}

export function splitQuestions(text: string): string[] {
  const units: string[] = [];

  for (const { start, end } of paragraphs(text)) {
    const para = text.slice(start, end);
    if (!para.trim()) continue;
    if (isBlockquote(para)) continue;

    const masked = mask(para);
    const marks: number[] = [];
    for (let i = 0; i < masked.length; i++) {
      if (masked[i] === "?") marks.push(i);
    }

    const paraUnits: string[] = [];
    if (marks.length === 0) {
      // No `?`: the whole paragraph is one ask, never dropped.
      const unit = cleanQuestion(para);
      if (hasContent(unit)) paraUnits.push(unit);
    } else {
      let cursor = 0;
      for (const mark of marks) {
        const unit = cleanQuestion(para.slice(cursor, mark + 1));
        if (hasContent(unit)) paraUnits.push(unit);
        cursor = mark + 1;
      }
      // Text after the last mark is an ask in its own right.
      const tail = cleanQuestion(para.slice(cursor));
      if (hasContent(tail)) paraUnits.push(tail);
    }

    // Fail-loud valve: a paragraph with real content that produced no unit
    // means the splitter could drop an ask. Refuse to split instead.
    if (paraUnits.length === 0 && hasContent(cleanQuestion(para))) {
      return [text.trim()];
    }
    units.push(...paraUnits);
  }

  if (units.length === 0) {
    const t = text.trim();
    return t ? [t] : [];
  }
  return units;
}
