// Print the answer cards with ANSI colors, to check the look without a full pi
// session. Run with: bun run demo
import { buildCardLines } from "./card";

const theme = {
  fg: (color: string, s: string) => {
    const code = color === "warning" ? 33 : color === "success" ? 32 : 39;
    return `\x1b[${code}m${s}\x1b[39m`;
  },
  bold: (s: string) => `\x1b[1m${s}\x1b[22m`,
};

const samples = [
  { unitId: "q1", question: "which dir are we working in?", answer: "/home/aagha/code/claude", answered: 1, total: 3, nextId: "q2" },
  { unitId: "q2", question: "did you commit the pi extension work?", answer: "Yes. The pi-multi-ask repo has 6 commits (splitter TDD through the card renderer) and a clean working tree. The parent-repo maps rows for it were also committed by the other session.", answered: 2, total: 3, nextId: "q3" },
  { unitId: "q3", question: "which unit restarts it?", answer: "urlshort.service", answered: 3, total: 3, nextId: null },
];

const WIDTH = 60;
for (const d of samples) {
  console.log(buildCardLines(d, theme, WIDTH).join("\n"));
  console.log("");
}
