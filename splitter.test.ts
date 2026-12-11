import { test, expect } from "bun:test";
import { splitQuestions, stripEscapeMarker } from "./splitter";

test("three questions on separate lines", () => {
  const text = "Is the service running?\nWhat port does it bind?\nWhich unit restarts it?";
  expect(splitQuestions(text)).toEqual([
    "Is the service running?",
    "What port does it bind?",
    "Which unit restarts it?",
  ]);
});

test("two questions on one line", () => {
  expect(splitQuestions("Is it running? What port does it bind?")).toEqual([
    "Is it running?",
    "What port does it bind?",
  ]);
});

test("multi-line question stays one unit", () => {
  expect(splitQuestions("What is the port\nthat urlshort binds?")).toEqual([
    "What is the port\nthat urlshort binds?",
  ]);
});

test("trailing non-question text is dropped", () => {
  expect(splitQuestions("Is it running?\nshow me the logs")).toEqual([
    "Is it running?",
  ]);
});

test("leading standalone statement is dropped", () => {
  expect(splitQuestions("reloaded\n\nwhich dir are we working in?")).toEqual([
    "which dir are we working in?",
  ]);
});

test("URL query string does not split", () => {
  expect(splitQuestions("https://example.com/search?q=x")).toEqual([
    "https://example.com/search?q=x",
  ]);
});

test("quoted question does not split", () => {
  expect(splitQuestions('He said "is it running?" then left')).toEqual([
    'He said "is it running?" then left',
  ]);
});

test("fenced block does not block splitting", () => {
  const text = "```\n   what port does urlshort bind?\n   which unit restarts it?\n```";
  expect(splitQuestions(text)).toEqual([
    "what port does urlshort bind?",
    "which unit restarts it?",
  ]);
});

test("indented question still splits", () => {
  const text = "q1: did you commit it?\n                   q2: it loads by default?";
  expect(splitQuestions(text)).toEqual([
    "did you commit it?",
    "it loads by default?",
  ]);
});

test("copied card border chars and qN prefix are stripped", () => {
  const text = "q1: did you commit it? │\n│ q2: it loads by default?";
  expect(splitQuestions(text)).toEqual([
    "did you commit it?",
    "it loads by default?",
  ]);
});

test("stray fence marker is dropped", () => {
  const text = "```\n   did you commit it?\n   it loads by default?";
  expect(splitQuestions(text)).toEqual([
    "did you commit it?",
    "it loads by default?",
  ]);
});

test("escape markers are stripped", () => {
  expect(stripEscapeMarker("!feedback?")).toBe("feedback?");
  expect(stripEscapeMarker("|feedback?")).toBe("feedback?");
  expect(stripEscapeMarker(">feedback?")).toBe("feedback?");
  expect(stripEscapeMarker(">>>feedback?")).toBe("feedback?");
  expect(stripEscapeMarker("   !feedback?")).toBe("feedback?");
});

test("no escape marker returns null", () => {
  expect(stripEscapeMarker("plain question?")).toBeNull();
});

test("no question mark returns one unit", () => {
  expect(splitQuestions("Tell me the port and restart command")).toEqual([
    "Tell me the port and restart command",
  ]);
});

test("double question mark is one unit", () => {
  expect(splitQuestions("Is it running??")).toEqual(["Is it running?"]);
});
