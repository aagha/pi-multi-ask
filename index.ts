import { getMarkdownTheme, type ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Container, Text } from "@earendil-works/pi-tui";
import { Type } from "typebox";
import { splitQuestions, stripEscapeMarker } from "./splitter";
import { Card, type AnswerDetails } from "./card";

interface Unit {
  id: string;
  text: string;
  status: "queued" | "done";
}

interface Batch {
  units: Unit[];
}

let batch: Batch | null = null;
let advanceTimer: ReturnType<typeof setTimeout> | null = null;
let nudges = 0;

const ADVANCE_MS = 3000;
const MAX_NUDGES = 1;

function cancelAdvance() {
  if (advanceTimer) {
    clearTimeout(advanceTimer);
    advanceTimer = null;
  }
}

const NEXT_CMD = /^(next|continue|go|n)$/i;

export default function (pi: ExtensionAPI) {
  function scheduleAdvance() {
    cancelAdvance();
    advanceTimer = setTimeout(() => {
      advanceTimer = null;
      if (!batch) return;
      const next = batch.units.find((u) => u.status === "queued");
      if (!next) return;
      // A reload tears down this instance but leaves its timer armed, so the
      // callback would call a stale pi and throw straight out of the event loop
      // (2026-12-11: /reload during a batch exited the process). The shutdown
      // handler below cancels it; this guard covers the race.
      try {
        pi.sendMessage(
          {
            customType: "pi-multi-ask-advance",
            content: `Answer ${next.id}: ${next.text}. Call deliver_answer with unitId "${next.id}".`,
            display: false,
          },
          { triggerTurn: true, deliverAs: "steer" },
        );
      } catch {
        // Stale after a reload: the batch went with the old instance.
      }
    }, ADVANCE_MS);
  }

  // "reload", "quit" and session replacement all tear this instance down. A
  // live advance timer must go with it, or it fires into a stale pi.
  pi.on("session_shutdown", () => {
    cancelAdvance();
    batch = null;
    nudges = 0;
  });

  // Watchdog: a batch unit whose turn ended without deliver_answer would leave
  // the batch stuck and hijack later input. Re-prompt once, then tell the user
  // how to retry or cancel. Skipped while the advance timer is armed (a normal
  // deliver just happened) and after an aborted run.
  pi.on("agent_settled", (_event, ctx) => {
    if (!batch || advanceTimer) return;
    const next = batch.units.find((u) => u.status === "queued");
    if (!next) return;
    if (_event.aborted) return;
    if (nudges >= MAX_NUDGES) {
      ctx.ui.notify(
        `pi-multi-ask: ${next.id} stalled. Send "next" to retry or "!cancel" to drop the batch.`,
        "warning",
      );
      return;
    }
    nudges++;
    try {
      pi.sendMessage(
        {
          customType: "pi-multi-ask-nudge",
          content: `Answer ${next.id}: ${next.text}. Call deliver_answer with unitId "${next.id}".`,
          display: false,
        },
        { triggerTurn: true, deliverAs: "steer" },
      );
    } catch {
      // Stale after a reload.
    }
  });

  pi.on("input", async (event, ctx) => {
    if (event.source !== "interactive" && event.source !== "rpc") return { action: "continue" };
    if (event.streamingBehavior) return { action: "continue" };

    // Cancel an active batch before the mid-batch branch hijacks the input.
    if (batch && /^!(cancel|stop|abort)$/i.test(event.text.trim())) {
      cancelAdvance();
      batch = null;
      nudges = 0;
      ctx.ui.notify("pi-multi-ask: batch cancelled.", "info");
      return { action: "handled" };
    }

    // Mid-batch: a batch is active and not finished. Treat input as "next" or steering.
    if (batch && batch.units.some((u) => u.status === "queued")) {
      cancelAdvance();
      nudges = 0;
      const next = batch.units.find((u) => u.status === "queued");
      if (!next) return { action: "continue" };

      if (NEXT_CMD.test(event.text.trim())) {
        return {
          action: "transform",
          text: `Answer ${next.id}: ${next.text}. Call deliver_answer with unitId "${next.id}".`,
        };
      }
      return {
        action: "transform",
        text: `Steering: ${event.text}\n\nAnswer ${next.id}: ${next.text}, incorporating the steering above. Call deliver_answer with unitId "${next.id}".`,
      };
    }

    // Escape hatch: a leading `!` or `|` means "don't split".
    const escaped = stripEscapeMarker(event.text);
    if (escaped !== null) return { action: "transform", text: escaped };

    const units = splitQuestions(event.text);
    if (units.length < 2) return { action: "continue" };

    batch = { units: units.map((text, i) => ({ id: `q${i + 1}`, text, status: "queued" })) };
    nudges = 0;
    const listing = batch.units.map((u) => `${u.id}: ${u.text}`).join("\n");
    const first = batch.units[0];

    return {
      action: "transform",
      text: `${event.text}\n\nAnswer the ${units.length} items below one at a time. Answer ${first.id} now: call deliver_answer with unitId "${first.id}" and the complete answer. Then stop — do not answer the rest yet; each will be prompted separately.\n\nItems:\n${listing}`,
    };
  });

  pi.registerTool({
    name: "deliver_answer",
    label: "Deliver answer",
    description:
      "Deliver the answer to one question from a multi-question batch. Call once per question, in order, with the full answer text.",
    promptSnippet: "Deliver the answer to one split question",
    promptGuidelines: [
      "Use deliver_answer to deliver one answer per turn in a multi-question batch. Put the complete answer in the answer parameter. Answer only one unitId per turn; after calling deliver_answer, stop and let the next question be prompted.",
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
      nudges = 0;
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

      if (next) {
        scheduleAdvance();
        return {
          content: [{ type: "text", text: `${unit.id} answered.` }],
          details,
          terminate: true,
        };
      }

      batch = null;
      return { content: [{ type: "text", text: `All ${total} questions answered.` }], details };
    },
    renderShell: "self",
    renderCall(_args, _theme, _context) {
      return new Container();
    },
    renderResult(result, _options, theme, _context) {
      const d = result.details as AnswerDetails;
      if (!d.unitId || !d.answer) return new Text("", 0, 0);
      return new Card(d, theme, getMarkdownTheme());
    },
  });
}
