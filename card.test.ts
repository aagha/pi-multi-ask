import { test, expect } from "bun:test";
import { buildCardLines } from "./card";

const plain = {
  fg: (_c: string, s: string) => s,
  bold: (s: string) => s,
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
  const lines = buildCardLines(d, plain, 40);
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
  const lines = buildCardLines(d, plain, 30);
  for (const l of lines) expect(l.length).toBeLessThanOrEqual(30);
  expect(lines[0]).toMatch(/^╭─+╮$/);
  expect(lines[lines.length - 1]).toMatch(/^╰─+╯$/);
});
