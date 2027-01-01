# pi-multi-ask

Answer every question in one message, one card at a time.

## Problem

Ask pi two or three questions in a single message and you get one unbroken wall of text. There is no boundary between the answers, so you cannot tell:

- where one answer ends and the next begins,
- which question is still being worked on,
- that pi silently skipped one of them.

Worse, you cannot act on an answer that is already ready while the rest are still running — you have to wait for the whole message to finish.

## What it does

pi-multi-ask splits your message into asks: bullet or numbered list items become one ask each, otherwise blank-line-separated paragraphs are split on each `?`. Each candidate is classified as a question, a task, or context; only questions and tasks become cards, while preambles, acknowledgements, quoted prose and plain statements are dropped as context. A `?`-less imperative is a task, never dropped; blockquote (`>`) paragraphs are quoted context. A status line on each card shows progress:

```
[1 of 3 answered] next: q2
```

Questions are extracted cleanly: indentation, copy-pasted card borders, `q1:` prefixes, and stray code fences are all stripped, so the card echoes just the question.

![Three answer cards rendered in the pi terminal](assets/cards.png)

## Install

```bash
pi install git:github.com/aagha/pi-multi-ask
```

Or, for a local checkout, symlink the repo into the extensions directory:

```bash
ln -s /path/to/pi-multi-ask ~/.pi/agent/extensions/pi-multi-ask
```

Run `/reload`. The extension loads automatically in every session.

## Use

Type two or more questions in one message:

```
is the urlshort service running? what port does it bind? which unit restarts it?
```

Each question is answered in its own card, in order. After each card there is a short pause: reply to steer the next question (your reply becomes context), say `next` to advance now, or do nothing and it auto-advances.

If an item needs a long-running command, the model launches it in the background and calls `defer_unit` instead of waiting. The deferred item shows a single orange inverse row (`q2 deferred · <note>`, with `q2 deferred` in bold) and the batch moves on to the next queued item. While the job runs, a layout row at the top of the TUI shows `q2 running in background · <note>` and clears when it finishes (in upstream pi, where there is no StackRoot layout, the same line renders in the widget slot above the editor). When the background job finishes, the model calls `deliver_answer` for that unit and its answer card replaces the row, marked `(deferred)`.

To skip splitting, start the message with `!` or `|`:

```
!this has a ? but it is one message, not questions
```

## How it works

- The `input` handler splits the message into candidate asks, keeps only questions and tasks (context is dropped), and injects the list when at least two asks remain.
- The `deliver_answer` tool renders one card per answer, then ends the turn.
- The `defer_unit` tool marks an ask `running` with an optional note and advances to the next queued ask straight away; the deferred unit's card is rendered later when `deliver_answer` arrives for it, so answers can complete out of order without blocking the batch.
- After a short pause the next ask is prompted; a reply in that window becomes steering.
- A watchdog re-prompts an ask once if a turn settles without `deliver_answer` or `defer_unit`, then tells you to send `next` to retry or `!cancel` to drop the batch. A reply during an active batch steers the current ask; `!cancel` clears the batch (a background job already launched keeps running). While only deferred units remain, your typed message is answered normally (visible in the transcript) and the batch stays alive for the late `deliver_answer`; a new multi-question message is not split until the batch finishes or is cancelled.
- Cards wrap to the terminal width and show a `[n of N answered]` progress line; a deferred row is a single orange inverse line.

## Future: option B (parallel subagents)

Today's defer path is model-driven: the model must launch long work with the `background` tool and call `defer_unit`, so real concurrency depends on the model cooperating. The later shape is extension-driven: the batch runner spawns each ask as its own async subagent (or detached headless `pi`) and collects results as they finish.

Tradeoffs:

- Real parallelism for every ask, with no reliance on the model choosing to defer.
- Costs a rewrite of the batch runner and a result path back from subagents into the parent session's cards.
- Higher token cost and per-unit session overhead; needs per-unit timeouts and clean cancellation.
- Ordering and card/status semantics stay the same (`queued` / `running` / `done`, deferred answers marked `(deferred)`).

## Development

```bash
bun test          # 34 tests (splitter + card)
bun run demo      # print the cards in your terminal
bun run screenshot # regenerate assets/cards.png
```

| File | Purpose |
|---|---|
| `index.ts` | extension entry: input split + `deliver_answer` tool |
| `splitter.ts` | deterministic question splitter |
| `card.ts` | width-aware card renderer |
| `demo.ts` | terminal preview of the cards |
| `scripts/screenshot.py` | renders the README screenshot |
