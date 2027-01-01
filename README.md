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

To skip splitting, start the message with `!` or `|`:

```
!this has a ? but it is one message, not questions
```

## How it works

- The `input` handler splits the message into candidate asks, keeps only questions and tasks (context is dropped), and injects the list when at least two asks remain.
- The `deliver_answer` tool renders one card per answer, then ends the turn.
- After a short pause the next ask is prompted; a reply in that window becomes steering.
- A watchdog re-prompts an ask once if a turn settles without `deliver_answer`, then tells you to send `next` to retry or `!cancel` to drop the batch. A reply during an active batch steers the current ask; `!cancel` clears the batch.
- Cards wrap to the terminal width and show a `[n of N answered]` progress line.

## Development

```bash
bun test          # 28 tests (splitter + card)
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
