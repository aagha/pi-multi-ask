// Deterministic ask splitter. A message is split into candidate asks: bullets or
// numbered list items are one ask each; otherwise blank-line-separated paragraphs
// are split on top-level `?` marks. Each candidate is then classified as a
// QUESTION, a TASK, or CONTEXT. Only question and task candidates become units;
// context (preamble, acknowledged notes, quoted prose, pure statements) is
// dropped, so a large descriptive prompt does not explode into one card per
// section. Blockquote `>` paragraphs are always context. A `?`-less imperative
// paragraph is a task, never dropped. Fenced and stray ``` / ~~~ lines are
// dropped, not treated as code, so a message pasted inside a fence still splits.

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
    .replace(/[│┃─━═╭╮╰╯]/g, " ")
    .replace(/^\s*(?:[-*+•]|\d+[.)]|\(\d+\))\s+/, "")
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

const LIST_ITEM = /^\s*(?:[-*+•]|\d+[.)]|\(\d+\))\s+/;

// Split a paragraph into list items when it contains any bullet/numbered line.
// A leading non-item line stays its own candidate; continuation lines belong to
// the item above them.
function listItems(para: string): string[] | null {
  const lines = para.split("\n");
  if (!lines.some((l) => LIST_ITEM.test(l))) return null;
  const items: string[] = [];
  let cur: string[] | null = null;
  for (const line of lines) {
    if (LIST_ITEM.test(line)) {
      if (cur) items.push(cur.join("\n"));
      cur = [line];
    } else if (cur) {
      cur.push(line);
    } else if (line.trim()) {
      items.push(line);
    }
  }
  if (cur) items.push(cur.join("\n"));
  return items;
}

const QUESTION_START =
  /^(what|why|how|when|where|who|which|whose|whom|is|are|was|were|do|does|did|can|could|should|would|will|shall|have|has|had|may|might|must)\b/i;

const TASK_VERBS =
  "do|run|fix|update|add|remove|delete|check|examine|show|give|list|compare|evaluate|create|write|read|open|look|tell|send|build|test|commit|push|install|restart|explain|answer|find|make|move|rename|copy|set|enable|disable|implement|review|verify|confirm|describe|summarize|summarise|draft|schedule|call|keep|stop|use|try|ensure|take|analyze|analyse|investigate|debug|diagnose|plan|design|refactor|clean|deploy|publish|sync|pull|fetch|load|save|print|report|acknowledge";

const TASK_START = new RegExp(`^(${TASK_VERBS})\\b`, "i");

const QUESTION_LABEL = /^(?:q\d+|question\s+\d+)\b/i;

function stripBullet(s: string): string {
  return s.replace(/^\s*(?:[-*+•]|\d+[.)]|\(\d+\))\s+/, "").trim();
}

// Classify one candidate: "question" and "task" become card units, null means
// context (premise, acknowledgement, quoted prose) and is dropped.
function classify(raw: string): "question" | "task" | null {
  const text = cleanQuestion(raw);
  if (!hasContent(text)) return null;
  if (mask(text).includes("?")) return "question";
  const body = stripBullet(text);
  if (!body) return null;
  if (QUESTION_LABEL.test(body)) return "question";
  if (QUESTION_START.test(body)) return "question";
  if (TASK_START.test(body)) return "task";
  return null;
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

function pushParagraph(para: string, units: string[]) {
  const masked = mask(para);
  const marks: number[] = [];
  for (let i = 0; i < masked.length; i++) {
    if (masked[i] === "?") marks.push(i);
  }

  if (marks.length === 0) {
    if (classify(para)) units.push(cleanQuestion(para));
    return;
  }

  let cursor = 0;
  for (const mark of marks) {
    const chunk = para.slice(cursor, mark + 1);
    if (classify(chunk)) units.push(cleanQuestion(chunk));
    cursor = mark + 1;
  }
  const tail = para.slice(cursor);
  if (classify(tail)) units.push(cleanQuestion(tail));
}

export function splitQuestions(text: string): string[] {
  const units: string[] = [];

  for (const { start, end } of paragraphs(text)) {
    const para = text.slice(start, end);
    if (!para.trim()) continue;
    if (isBlockquote(para)) continue;

    const items = listItems(para);
    if (items) {
      for (const item of items) {
        if (classify(item)) units.push(cleanQuestion(item));
      }
      continue;
    }

    pushParagraph(para, units);
  }

  return units;
}
