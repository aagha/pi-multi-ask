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

test("trailing non-question text becomes its own unit", () => {
  expect(splitQuestions("Is it running?\nshow me the logs")).toEqual([
    "Is it running?",
    "show me the logs",
  ]);
});

test("a leading standalone statement is context, not a unit", () => {
  expect(splitQuestions("reloaded\n\nwhich dir are we working in?")).toEqual([
    "which dir are we working in?",
  ]);
});

test("imperative tasks and questions are units; declarative context is dropped", () => {
  const text = [
    "examine /home/aagha/code/claude/projects/c1-c7-candles and see if it's structured like this",
    "",
    "i have a problem on a project using Hermes where I'm using deepseek flash and want to switch to pro. I want to see if there's a way to switch back and forth.",
    "",
    "is there an existing skill out there already aimed at this?",
    "",
    "how would we structure this so we don't have doc drift?",
  ].join("\n");
  expect(splitQuestions(text)).toEqual([
    "examine /home/aagha/code/claude/projects/c1-c7-candles and see if it's structured like this",
    "is there an existing skill out there already aimed at this?",
    "how would we structure this so we don't have doc drift?",
  ]);
});

test("preamble and acknowledgement never become cards", () => {
  const text = [
    "so a turn might look like",
    "",
    "- do x",
    "- question 1 (q1)",
    "- acknowledgement",
    "- q2",
    "- do y",
    "- q3",
    "",
    "in this case, we need to discuss what to do. The ack does not need a card. each question does. I think a task (do x|y) should too.",
  ].join("\n");
  expect(splitQuestions(text)).toEqual([
    "do x",
    "question 1 (q1)",
    "q2",
    "do y",
    "q3",
  ]);
});

test("a large exploratory prompt with no asks yields no units", () => {
  const text = [
    "the repo layout is flat.",
    "",
    "the scripts folder has 90 files.",
    "",
    "the knowledge base is 81 KB.",
  ].join("\n");
  expect(splitQuestions(text)).toEqual([]);
});

test("a task and a question together are two units", () => {
  expect(splitQuestions("do x\n\nwhat is the port?")).toEqual(["do x", "what is the port?"]);
});

test("blockquote paragraphs are context, never questions", () => {
  const text = "> was this answered?\n\ndid this get answered?";
  expect(splitQuestions(text)).toEqual(["did this get answered?"]);
});

test("a message that starts with a blockquote still splits", () => {
  const text = "> quoted text here?\n\nexamine the folder\n\nis it structured like this?";
  expect(splitQuestions(text)).toEqual(["examine the folder", "is it structured like this?"]);
});

test("URL query string is context, not a question", () => {
  expect(splitQuestions("https://example.com/search?q=x")).toEqual([]);
});

test("quoted question is context, not a question", () => {
  expect(splitQuestions('He said "is it running?" then left')).toEqual([]);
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

test("heavy horizontal card border is stripped from list items", () => {
  const text = [
    "- do x: read projects/pi-multi-ask/splitter.ts ━",
    "- what does classify return for a preamble? ━",
    "- acknowledgement",
  ].join("\n");
  expect(splitQuestions(text)).toEqual([
    "do x: read projects/pi-multi-ask/splitter.ts",
    "what does classify return for a preamble?",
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
  expect(stripEscapeMarker("   !feedback?")).toBe("feedback?");
});

test("a leading blockquote is not an escape marker", () => {
  expect(stripEscapeMarker(">feedback?")).toBeNull();
  expect(stripEscapeMarker(">>>feedback?")).toBeNull();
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
