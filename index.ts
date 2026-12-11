import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Box, Container, Text } from "@earendil-works/pi-tui";
import { Type } from "typebox";
import { splitQuestions } from "./splitter";

interface Unit {
  id: string;
  text: string;
  status: "queued" | "done";
}

interface Batch {
  units: Unit[];
}

interface AnswerDetails {
  unitId: string;
  question: string;
  answer: string;
  answered: number;
  total: number;
  nextId: string | null;
}

let batch: Batch | null = null;

export default function (pi: ExtensionAPI) {
  pi.on("input", async (event, ctx) => {
    // Only auto-split a fresh, idle message. Skip extension-injected and mid-stream messages.
    if (event.source !== "interactive" && event.source !== "rpc") return { action: "continue" };
    if (event.streamingBehavior) return { action: "continue" };

    const units = splitQuestions(event.text);
    if (units.length < 2) return { action: "continue" };

    batch = { units: units.map((text, i) => ({ id: `q${i + 1}`, text, status: "queued" })) };
    const ids = batch.units.map((u) => u.id).join(", ");
    const listing = batch.units.map((u) => `${u.id}: ${u.text}`).join("\n");

    return {
      action: "transform",
      text: `${event.text}\n\nAnswer the ${units.length} questions above one at a time, in this order: ${ids}. For each question call the deliver_answer tool exactly once: set unitId to the question id and answer to the complete answer. Do not write any answer in prose; every answer must go through deliver_answer.\n\nQuestions:\n${listing}`,
    };
  });

  pi.registerTool({
    name: "deliver_answer",
    label: "Deliver answer",
    description:
      "Deliver the answer to one question from a multi-question batch. Call once per question, in order, with the full answer text.",
    promptSnippet: "Deliver the answer to one split question",
    promptGuidelines: [
      "Use deliver_answer to deliver each answer in a multi-question batch. One call per unitId, in order. Put the complete answer in the answer parameter; do not write answers in prose while a batch is active.",
    ],
    parameters: Type.Object({
      unitId: Type.String({ description: "The question id, e.g. q1" }),
      answer: Type.String({ description: "The full answer text for this question" }),
    }),
    async execute(_toolCallId, params, _signal, _onUpdate, _ctx) {
      const noBatch = (msg: string): { content: { type: string; text: string }[]; details: AnswerDetails } => ({
        content: [{ type: "text", text: msg }],
        details: { unitId: "", question: "", answer: "", answered: 0, total: 0, nextId: null },
      });

      if (!batch) return noBatch("No active batch. Ask a new multi-question message.");
      const unit = batch.units.find((u) => u.id === params.unitId);
      if (!unit) {
        return noBatch(
          `Unknown unitId "${params.unitId}". Valid: ${batch.units.map((u) => u.id).join(", ")}.`,
        );
      }

      unit.status = "done";
      const answered = batch.units.filter((u) => u.status === "done").length;
      const total = batch.units.length;
      const next = batch.units.find((u) => u.status === "queued") ?? null;

      const details: AnswerDetails = {
        unitId: unit.id,
        question: unit.text,
        answer: params.answer,
        answered,
        total,
        nextId: next ? next.id : null,
      };

      const contentText = next
        ? `${unit.id} answered. Next: ${next.id} — ${next.text}. Call deliver_answer for ${next.id}.`
        : `All ${total} questions answered.`;

      if (!next) batch = null;

      return { content: [{ type: "text", text: contentText }], details };
    },
    renderShell: "self",
    renderCall(_args, _theme, _context) {
      return new Container();
    },
    renderResult(result, _options, theme, _context) {
      const d = result.details as AnswerDetails;
      if (!d.unitId || !d.answer) return new Text("", 0, 0);

      const headerText = `${d.unitId} · ${d.question}`;
      const statusText = `[${d.answered} of ${d.total} answered]${d.nextId ? ` next: ${d.nextId}` : ""}`;
      const bodyLines = d.answer.split("\n");
      const innerW = Math.max(headerText.length, statusText.length, ...bodyLines.map((l) => l.length));

      const border = (s: string) => theme.fg("warning", s);
      const pad = (n: number) => " ".repeat(n);
      const out: string[] = [];
      out.push(border(`╭${"─".repeat(innerW + 2)}╮`));
      out.push(`${border("│")} ${theme.bold(headerText)}${pad(innerW - headerText.length)} ${border("│")}`);
      out.push(`${border("│")}${pad(innerW + 2)}${border("│")}`);
      for (const line of bodyLines) {
        out.push(`${border("│")} ${line}${pad(innerW - line.length)} ${border("│")}`);
      }
      out.push(`${border("│")}${pad(innerW + 2)}${border("│")}`);
      out.push(`${border("│")} ${theme.fg(d.nextId ? "warning" : "success", statusText)}${pad(innerW - statusText.length)} ${border("│")}`);
      out.push(border(`╰${"─".repeat(innerW + 2)}╯`));

      const box = new Box(1, 1, (t) => theme.bg("customMessageBg", t));
      box.addChild(new Text(out.join("\n"), 0, 0));
      return box;
    },
  });
}
