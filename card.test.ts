import { test, expect } from "bun:test";
import type { MarkdownTheme } from "@earendil-works/pi-tui";
import { buildCardLines, buildDeferredRow } from "./card";

const plain = {
  fg: (_c: string, s: string) => s,
  bold: (s: string) => s,
  inverse: (s: string) => s,
};

const inverseMarked = {
  fg: (c: string, s: string) => `<${c}>${s}</${c}>`,
  bold: (s: string) => s,
  inverse: (s: string) => `<inv>${s}</inv>`,
};

const plainMarkdownTheme: MarkdownTheme = {
  heading: (s) => s,
  link: (s) => s,
  linkUrl: (s) => s,
  code: (s) => s,
  codeBlock: (s) => s,
  codeBlockBorder: (s) => s,
  quote: (s) => s,
  quoteBorder: (s) => s,
  hr: (s) => s,
  listBullet: (s) => s,
  bold: (s) => s,
  italic: (s) => s,
  strikethrough: (s) => s,
  underline: (s) => s,
};

test("card renders bordered with header, answer, status", () => {
  const d = {
    unitId: "q1",
    question: "which dir?",
    answer: "/home/aagha/code/claude",
    answered: 1,
    total: 2,
    nextId: "q2",
  };
  const lines = buildCardLines(d, plain, plainMarkdownTheme, 40);
  expect(lines[0]).toMatch(/^╭─+╮$/);
  expect(lines[1]).toContain("q1 · which dir?");
  expect(lines[3]).toContain("/home/aagha/code/claude");
  expect(lines[5]).toContain("[1 of 2 answered] next: q2");
  expect(lines[6]).toMatch(/^╰─+╯$/);
});

test("long answer wraps within the card width", () => {
  const d = {
    unitId: "q1",
    question: "did you commit it?",
    answer: "Yes. The repo has several commits and a clean working tree.",
    answered: 1,
    total: 2,
    nextId: "q2",
  };
  const lines = buildCardLines(d, plain, plainMarkdownTheme, 30);
  for (const l of lines) expect(l.length).toBeLessThanOrEqual(30);
  expect(lines[0]).toMatch(/^╭─+╮$/);
  expect(lines[lines.length - 1]).toMatch(/^╰─+╯$/);
});

test("question and answer render inline markdown", () => {
  const d = {
    unitId: "q1",
    question: "**which** dir?",
    answer: "Use **bold** and *italic* and `code`.",
    answered: 1,
    total: 1,
    nextId: null,
  };
  const lines = buildCardLines(d, plain, plainMarkdownTheme, 50);
  expect(lines[1]).toContain("q1 · which dir?");
  expect(lines[1]).not.toContain("**");
  const body = lines.slice(3, -2).join("\n");
  expect(body).toContain("Use bold and italic and code.");
  expect(body).not.toContain("**");
  expect(body).not.toContain("`");
});

test("GFM table renders with aligned columns", () => {
  const d = {
    unitId: "q1",
    question: "table?",
    answer: "| Name | Value |\n|---|---|\n| a | 12345 |\n| longer | 7 |",
    answered: 1,
    total: 1,
    nextId: null,
  };
  const lines = buildCardLines(d, plain, plainMarkdownTheme, 40);
  const table = lines.slice(3, 10).map((l) => l.slice(2, -2).trimEnd());
  expect(table).toEqual([
    "┌────────┬───────┐",
    "│ Name   │ Value │",
    "├────────┼───────┤",
    "│ a      │ 12345 │",
    "├────────┼───────┤",
    "│ longer │ 7     │",
    "└────────┴───────┘",
  ]);
});

test("whitespace-only answer renders deterministically", () => {
  const d = {
    unitId: "q1",
    question: "q",
    answer: "   \n  ",
    answered: 1,
    total: 1,
    nextId: null,
  };
  const lines = buildCardLines(d, plain, plainMarkdownTheme, 30);
  expect(lines).toEqual([
    "╭────────────────────────────╮",
    "│ q1 · q                     │",
    "│                            │",
    "│                            │",
    "│ [1 of 1 answered]          │",
    "╰────────────────────────────╯",
  ]);
});

test("deferred row is one orange inverse line with id and note", () => {
  const row = buildDeferredRow({ unitId: "q2", note: "sleep 45" }, inverseMarked, 40);
  expect(row).toBe(`<inv><warning>${" q2 deferred · sleep 45".padEnd(40)}</warning></inv>`);
  expect(row).not.toContain("\n");
});

test("deferred row without a note shows just the defer label", () => {
  const row = buildDeferredRow({ unitId: "q3" }, plain, 20);
  expect(row).toBe(" q3 deferred        ");
});

test("deferred row truncates long notes to the width", () => {
  const row = buildDeferredRow({ unitId: "q2", note: "a very long background job note" }, plain, 16);
  expect(row.length).toBe(16);
  expect(row.startsWith(" q2 deferred")).toBe(true);
});

test("deferred card marks the answer as deferred in its status line", () => {
  const d = {
    unitId: "q2",
    question: "long task?",
    answer: "done later",
    answered: 2,
    total: 2,
    nextId: null,
    deferred: true,
  };
  const lines = buildCardLines(d, plain, plainMarkdownTheme, 40);
  expect(lines[5]).toContain("[2 of 2 answered] (deferred)");
});
