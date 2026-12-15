import { test, expect } from "bun:test";
import type { MarkdownTheme } from "@earendil-works/pi-tui";
import { buildCardLines } from "./card";

const plain = {
  fg: (_c: string, s: string) => s,
  bold: (s: string) => s,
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
