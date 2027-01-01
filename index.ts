import { getMarkdownTheme, type ExtensionAPI, type ExtensionContext } from "@earendil-works/pi-coding-agent";
import { Container, Text } from "@earendil-works/pi-tui";
import { Type } from "typebox";
import { splitQuestions, stripEscapeMarker } from "./splitter";
import { Card, DeferredRow, buildDeferredRow, type AnswerDetails, type DeferredDetails } from "./card";

interface Unit {
  id: string;
  text: string;
  status: "queued" | "running" | "done";
  note?: string;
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

function nextQueued(): Unit | null {
  return batch?.units.find((u) => u.status === "queued") ?? null;
}

// Running indicator: a real layout row at the top of the transcript (same
// StackRoot technique as detached-agents-widget), visible while any deferred
// unit runs. setWidget alone only places above/below the editor, and setHeader
// only replaces the startup header.
interface StackEntry {
  component: unknown;
  basis: string;
  grow: number;
  shrink: number;
  minSize: number;
}
interface StackRoot {
  entries: StackEntry[];
  children: unknown[];
}
interface TuiLike {
  getMountedRoots?: () => unknown[];
  children?: unknown[];
  requestRender?: () => void;
}
interface ThemeLike {
  fg(color: string, text: string): string;
  bold(text: string): string;
  inverse?(text: string): string;
}

let runningDetails: DeferredDetails[] = [];
let runningRow: RunningRow | null = null;

function findStackRoot(tui: unknown): StackRoot | undefined {
  const internals = tui as TuiLike;
  const roots =
    typeof internals.getMountedRoots === "function" ? internals.getMountedRoots() : (internals.children ?? []);
  for (const root of roots) {
    const candidate = root as StackRoot;
    if (Array.isArray(candidate.entries) && Array.isArray(candidate.children)) return candidate;
  }
  return undefined;
}

class RunningRow {
  private tui: TuiLike | undefined;
  private root: StackRoot | undefined;

  constructor(private readonly theme: ThemeLike) {}

  setTui(tui: TuiLike): void {
    this.tui = tui;
  }

  invalidate(): void {}

  detach(): void {
    const root = this.root;
    if (!root) return;
    const i = root.entries.findIndex((e) => e.component === this);
    if (i >= 0) root.entries.splice(i, 1);
    const ci = root.children.indexOf(this);
    if (ci >= 0) root.children.splice(ci, 1);
    this.root = undefined;
  }

  requestRender(): void {
    this.tui?.requestRender?.();
  }

  isAttached(): boolean {
    return !!this.root && this.root.entries.some((e) => e.component === this);
  }

  ensureAttached(): void {
    const tui = this.tui;
    if (!tui) return;
    const root = findStackRoot(tui);
    if (!root) return;
    if (this.root && this.root !== root) {
      const i = this.root.entries.findIndex((e) => e.component === this);
      if (i >= 0) this.root.entries.splice(i, 1);
      const ci = this.root.children.indexOf(this);
      if (ci >= 0) this.root.children.splice(ci, 1);
    }
    this.root = root;
    // Already attached: leave the position alone. Other top rows (sticky,
    // detached-agents) attach at the same index, and re-asserting our index
    // every frame fights them in an infinite splice/render loop.
    if (root.entries.some((e) => e.component === this)) return;
    const sticky = root.entries.findIndex(
      (e) => ((e.component as { constructor?: { name?: string } })?.constructor?.name || "").includes("StickyMessageBar"),
    );
    const desired = sticky >= 0 ? sticky + 1 : 0;
    root.entries.splice(desired, 0, { component: this, basis: "auto", grow: 0, shrink: 0, minSize: 0 });
    root.children.splice(desired, 0, this);
    tui.requestRender?.();
  }

  render(width: number): string[] {
    if (!runningDetails.length) return [];
    return runningDetails.map((d) => buildDeferredRow(d, this.theme, width, "running in background"));
  }
}

let reconcileTimer: ReturnType<typeof setInterval> | null = null;

function startReconcile(): void {
  if (reconcileTimer) return;
  reconcileTimer = setInterval(() => {
    if (!runningRow || !runningDetails.length) return;
    runningRow.ensureAttached();
    runningRow.requestRender();
  }, 1000);
  reconcileTimer.unref?.();
}

function installRunningWidget(ctx: ExtensionContext): void {
  if (ctx.mode !== "tui") return;
  try {
    ctx.ui.setWidget("pi-multi-ask-running", (tui, theme) => {
      const row = new RunningRow(theme);
      row.setTui(tui);
      runningRow = row;
      row.ensureAttached();
      // pi-bolt fullscreen exposes a StackRoot: the row is spliced at the top
      // of the TUI and the widget slot stays empty. Upstream pi has no such
      // root: fall back to rendering the same lines in the widget slot.
      return {
        render: (width: number) =>
          row.isAttached() || !runningDetails.length
            ? []
            : runningDetails.map((d) => buildDeferredRow(d, theme, width, "running in background")),
        invalidate: () => {},
      };
    });
    startReconcile();
  } catch {
    // No UI (print mode) or stale ctx.
  }
}

function refreshRunningIndicator(ctx: ExtensionContext): void {
  try {
    const running = batch?.units.filter((u) => u.status === "running") ?? [];
    runningDetails = running.map((u) => ({ unitId: u.id, note: u.note }));
    if (!runningDetails.length) {
      if (runningRow) {
        runningRow.detach();
        runningRow.requestRender();
      }
      return;
    }
    if (!runningRow) installRunningWidget(ctx);
    if (runningRow) {
      runningRow.ensureAttached();
      runningRow.requestRender();
    }
  } catch {
    // No UI (print mode) or stale ctx.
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
            content: `Answer ${next.id}: ${next.text}. Call deliver_answer with unitId "${next.id}". If this needs a long-running command, launch it with the background tool, then call defer_unit with unitId "${next.id}" and a short note, and stop.`,
            display: false,
          },
          { triggerTurn: true, deliverAs: "steer" },
        );
      } catch {
        // Stale after a reload: the batch went with the old instance.
      }
    }, ADVANCE_MS);
  }

  pi.on("session_start", (_event, ctx) => {
    runningDetails = [];
    installRunningWidget(ctx);
  });

  // "reload", "quit" and session replacement all tear this instance down. A
  // live advance timer must go with it, or it fires into a stale pi.
  pi.on("session_shutdown", (_event, ctx) => {
    cancelAdvance();
    if (reconcileTimer) {
      clearInterval(reconcileTimer);
      reconcileTimer = null;
    }
    batch = null;
    nudges = 0;
    runningDetails = [];
    if (runningRow) {
      runningRow.detach();
      runningRow.requestRender();
    }
    runningRow = null;
    try {
      ctx.ui.setWidget("pi-multi-ask-running", undefined);
    } catch {}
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
          content: `Answer ${next.id}: ${next.text}. Call deliver_answer with unitId "${next.id}". If this needs a long-running command, launch it with the background tool, then call defer_unit with unitId "${next.id}" and a short note, and stop.`,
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
      refreshRunningIndicator(ctx);
      ctx.ui.notify("pi-multi-ask: batch cancelled.", "info");
      return { action: "handled" };
    }

    // Mid-batch: a batch is active and not finished. Treat input as "next" or steering.
    if (batch && batch.units.some((u) => u.status === "queued" || u.status === "running")) {
      cancelAdvance();
      nudges = 0;
      const next = nextQueued();
      if (!next) {
        // Only deferred units remain. Never swallow what the user typed: let the
        // message through so it stays visible and gets answered while the timed
        // task finishes in the background. The batch state is kept for the late
        // deliver_answer.
        return { action: "continue" };
      }

      if (NEXT_CMD.test(event.text.trim())) {
        return {
          action: "transform",
          text: `Answer ${next.id}: ${next.text}. Call deliver_answer with unitId "${next.id}". If this needs a long-running command, launch it with the background tool, then call defer_unit with unitId "${next.id}" and a short note, and stop.`,
        };
      }
      return {
        action: "transform",
        text: `Steering: ${event.text}\n\nAnswer ${next.id}: ${next.text}, incorporating the steering above. Call deliver_answer with unitId "${next.id}". If this needs a long-running command, launch it with the background tool, then call defer_unit with unitId "${next.id}" and a short note, and stop.`,
      };
    }

    // Escape hatch: a leading `!` or `|` means "don't split".
    const escaped = stripEscapeMarker(event.text);
    if (escaped !== null) return { action: "transform", text: escaped };

    const units = splitQuestions(event.text);
    if (units.length < 2) return { action: "continue" };

    // A deferred unit may still be running from an earlier batch. Don't
    // overwrite that batch with a new split; answer this message as typed.
    if (batch) {
      const running = batch.units.filter((u) => u.status === "running");
      ctx.ui.notify(
        `pi-multi-ask: deferred ${running.map((u) => u.id).join(", ")} still running; answering this message without splitting. Send "!cancel" to drop the batch.`,
        "info",
      );
      return { action: "continue" };
    }

    batch = { units: units.map((text, i) => ({ id: `q${i + 1}`, text, status: "queued" })) };
    nudges = 0;
    const listing = batch.units.map((u) => `${u.id}: ${u.text}`).join("\n");
    const first = batch.units[0];

    return {
      action: "transform",
      text: `${event.text}\n\nAnswer the ${units.length} items below one at a time. Answer ${first.id} now: call deliver_answer with unitId "${first.id}" and the complete answer. If ${first.id} needs a long-running command, launch it with the background tool, then call defer_unit with unitId "${first.id}" and a short note instead, and stop; the batch moves on to the next item. Then stop — do not answer the rest yet; each will be prompted separately.\n\nItems:\n${listing}`,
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
    async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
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
      if (unit.status === "done") return noBatch(`${unit.id} is already answered.`);

      const wasDeferred = unit.status === "running";
      unit.status = "done";
      delete unit.note;
      nudges = 0;
      const answered = batch.units.filter((u) => u.status === "done").length;
      const total = batch.units.length;
      const next = nextQueued();
      const running = batch.units.filter((u) => u.status === "running");
      refreshRunningIndicator(ctx);

      const details: AnswerDetails = {
        unitId: unit.id,
        question: unit.text,
        answer: params.answer,
        answered,
        total,
        nextId: next ? next.id : null,
        deferred: wasDeferred,
      };

      if (next) {
        scheduleAdvance();
        return {
          content: [{ type: "text", text: `${unit.id} answered.` }],
          details,
          terminate: true,
        };
      }

      if (running.length) {
        cancelAdvance();
        return {
          content: [
            {
              type: "text",
              text: `${unit.id} answered. Waiting on deferred: ${running.map((u) => u.id).join(", ")}.`,
            },
          ],
          details,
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

  pi.registerTool({
    name: "defer_unit",
    label: "Defer unit",
    description:
      "Defer one question of a multi-question batch while a long task runs in the background. Call after launching the long task with the background tool. Marks the unit running and advances to the next queued unit immediately.",
    promptSnippet: "Defer one split question while its long task runs in the background",
    promptGuidelines: [
      "In a multi-question batch, when a unit needs a long-running command, launch it with the background tool, then call defer_unit with that unitId and a short note (for example the job id). Do not call deliver_answer for it yet; call deliver_answer for that unitId when the background job finishes. After defer_unit, stop and let the next queued unit be prompted.",
    ],
    parameters: Type.Object({
      unitId: Type.String({ description: "The question id to defer, e.g. q2" }),
      note: Type.Optional(Type.String({ description: "Short note, e.g. the background job id" })),
    }),
    async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
      const errorResult = (msg: string): { content: { type: string; text: string }[]; details: DeferredDetails } => ({
        content: [{ type: "text", text: msg }],
        details: { unitId: "" },
      });

      if (!batch) return errorResult("No active batch. Ask a new multi-question message.");
      const unit = batch.units.find((u) => u.id === params.unitId);
      if (!unit) {
        return errorResult(
          `Unknown unitId "${params.unitId}". Valid: ${batch.units.map((u) => u.id).join(", ")}.`,
        );
      }
      if (unit.status === "done") return errorResult(`${unit.id} is already answered.`);
      if (unit.status === "running") return errorResult(`${unit.id} is already deferred.`);

      unit.status = "running";
      unit.note = params.note;
      nudges = 0;
      refreshRunningIndicator(ctx);

      const next = nextQueued();
      if (next) scheduleAdvance();
      else cancelAdvance();

      return {
        content: [
          {
            type: "text",
            text: next
              ? `${unit.id} deferred${params.note ? ` (${params.note})` : ""}. Next: ${next.id}.`
              : `${unit.id} deferred${params.note ? ` (${params.note})` : ""}.`,
          },
        ],
        details: { unitId: unit.id, note: params.note },
        terminate: true,
      };
    },
    renderShell: "self",
    renderCall(_args, _theme, _context) {
      return new Container();
    },
    renderResult(result, _options, theme, _context) {
      const d = result.details as DeferredDetails;
      if (!d.unitId) return new Text("", 0, 0);
      return new DeferredRow(d, theme);
    },
  });
}
