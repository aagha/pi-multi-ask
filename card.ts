export interface AnswerDetails {
  unitId: string;
  question: string;
  answer: string;
  answered: number;
  total: number;
  nextId: string | null;
}

export interface CardTheme {
  fg(color: string, text: string): string;
  bg(color: string, text: string): string;
  bold(text: string): string;
}

// Returns the bordered card text. The caller wraps it in a Box to apply the
// background, and in the TUI the renderResult passes the real Theme.
export function renderCardText(d: AnswerDetails, theme: CardTheme): string {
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
  return out.join("\n");
}
