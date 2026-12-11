// Print the answer cards with ANSI colors, to check the look without a full pi
// session. Run with: bun run demo
import { renderCardText } from "./card";

const theme = {
  fg: (color: string, s: string) => {
    const code = color === "warning" ? 33 : color === "success" ? 32 : 39;
    return `\x1b[${code}m${s}\x1b[39m`;
  },
  bg: (_color: string, s: string) => `\x1b[40m${s}\x1b[49m`,
  bold: (s: string) => `\x1b[1m${s}\x1b[22m`,
};

const samples = [
  { unitId: "q1", question: "which dir are we working in?", answer: "/home/aagha/code/claude", answered: 1, total: 3, nextId: "q2" },
  { unitId: "q2", question: "what port does it bind?", answer: "127.0.0.1:8183", answered: 2, total: 3, nextId: "q3" },
  { unitId: "q3", question: "which unit restarts it?", answer: "urlshort.service", answered: 3, total: 3, nextId: null },
];

for (const d of samples) {
  const text = renderCardText(d, theme);
  // Simulate the Box background: apply bg to each line.
  const lines = text.split("\n").map((l) => theme.bg("customMessageBg", l));
  console.log(lines.join("\n"));
  console.log("");
}
