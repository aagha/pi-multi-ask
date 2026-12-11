# pi-multi-ask

Split a multi-question prompt into per-question answer cards for the pi coding agent.

Send several questions in one message. Each question becomes its own card, answered and delivered as soon as it is ready, with a status line showing progress.

## Status

Phase 1 (single turn, sequential, no mid-flight steering). In development.

## Structure

- `index.ts` - extension entry
- `splitter.ts` - deterministic question splitter
- `splitter.test.ts` - splitter tests

## Test

```bash
bun test
```
