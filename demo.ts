// Print the answer cards with ANSI colors, to check the look without a full pi
// session. Run with: bun run demo
import { buildCardLines } from "./card";
import type { MarkdownTheme } from "@earendil-works/pi-tui";

const theme = {
  fg: (color: string, s: string) => {
    const code = color === "warning" ? 33 : color === "success" ? 32 : 39;
    return `\x1b[${code}m${s}\x1b[39m`;
  },
  bold: (s: string) => `\x1b[1m${s}\x1b[22m`,
};

const markdownTheme: MarkdownTheme = {
  heading: (s) => `\x1b[1m${s}\x1b[22m`,
  link: (s) => s,
  linkUrl: (s) => s,
  code: (s) => s,
  codeBlock: (s) => s,
  codeBlockBorder: (s) => s,
  quote: (s) => s,
  quoteBorder: (s) => s,
  hr: (s) => s,
  listBullet: (s) => s,
  bold: (s) => `\x1b[1m${s}\x1b[22m`,
  italic: (s) => `\x1b[3m${s}\x1b[23m`,
  strikethrough: (s) => s,
  underline: (s) => s,
};

const samples = [
  { unitId: "q1", question: "which dir are we working in?", answer: "/home/aagha/code/claude", answered: 1, total: 3, nextId: "q2" },
  { unitId: "q2", question: "did you commit the pi extension work?", answer: "Yes. The pi-multi-ask repo has 6 commits (splitter TDD through the card renderer) and a clean working tree. The parent-repo maps rows for it were also committed by the other session.", answered: 2, total: 3, nextId: "q3" },
  { unitId: "q3", question: "which unit restarts it?", answer: "urlshort.service", answered: 3, total: 3, nextId: null },
];

const WIDTH = 60;
for (const d of samples) {
  console.log(buildCardLines(d, theme, markdownTheme, WIDTH).join("\n"));
  console.log("");
}
