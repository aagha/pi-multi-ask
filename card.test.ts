import { test, expect } from "bun:test";
import { renderCardText } from "./card";

const plain = {
  fg: (_c: string, s: string) => s,
  bg: (_c: string, s: string) => s,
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
  const lines = renderCardText(d, plain).split("\n");
  expect(lines.length).toBe(7);
  expect(lines[0]).toMatch(/^╭─+╮$/);
  expect(lines[1]).toContain("q1 · which dir?");
  expect(lines[3]).toContain("/home/aagha/code/claude");
  expect(lines[5]).toContain("[1 of 2 answered] next: q2");
  expect(lines[6]).toMatch(/^╰─+╯$/);
});

test("final card has no next id", () => {
  const d = {
    unitId: "q3",
    question: "which unit?",
    answer: "urlshort.service",
    answered: 3,
    total: 3,
    nextId: null,
  };
  const text = renderCardText(d, plain);
  expect(text).toContain("[3 of 3 answered]");
  expect(text).not.toContain("next:");
});
