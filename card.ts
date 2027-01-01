import {
  Markdown,
  visibleWidth,
  wrapTextWithAnsi,
  type Component,
  type MarkdownTheme,
} from "@earendil-works/pi-tui";

export interface AnswerDetails {
  unitId: string;
  question: string;
  answer: string;
  answered: number;
  total: number;
  nextId: string | null;
  deferred?: boolean;
}

export interface DeferredDetails {
  unitId: string;
  note?: string;
}

export interface CardTheme {
  fg(color: string, text: string): string;
  bold(text: string): string;
  inverse?(text: string): string;
}

const ANSI_INVERSE = (s: string) => `\x1b[7m${s}\x1b[27m`;

export function buildDeferredRow(
  d: DeferredDetails,
  theme: CardTheme,
  width: number,
  label = "deferred",
): string {
  const w = Math.max(1, width);
  const labelText = `${d.unitId} ${label}`;
  const plain = ` ${labelText}${d.note ? ` · ${d.note}` : ""}`;
  const clipped = plain.length > w ? plain.slice(0, w) : plain;
  const shownLabel = clipped.length <= 1 ? "" : clipped.slice(1, Math.min(clipped.length, 1 + labelText.length));
  const rest = clipped.slice(1 + shownLabel.length);
  const pad = " ".repeat(Math.max(0, w - clipped.length));
  const styled = ` ${theme.bold(shownLabel)}${rest}${pad}`;
  return (theme.inverse ?? ANSI_INVERSE)(theme.fg("warning", styled));
}

export class DeferredRow implements Component {
  constructor(
    private readonly details: DeferredDetails,
    private readonly theme: CardTheme,
    private readonly label?: string,
  ) {}

  render(width: number): string[] {
    return [buildDeferredRow(this.details, this.theme, width, this.label)];
  }

  invalidate(): void {}
}

export class DeferredRows implements Component {
  constructor(
    private readonly details: DeferredDetails[],
    private readonly theme: CardTheme,
    private readonly label?: string,
  ) {}

  render(width: number): string[] {
    return this.details.map((d) => buildDeferredRow(d, this.theme, width, this.label));
  }

  invalidate(): void {}
}

// Width-aware card. Content wraps to `width` so the border never overflows the
// terminal. Total line width = innerW + 4 (two border chars + two padding spaces).
export function buildCardLines(
  d: AnswerDetails,
  theme: CardTheme,
  markdownTheme: MarkdownTheme,
  width: number,
): string[] {
  const innerW = Math.max(1, width - 4);
  const headerText = `${d.unitId} · ${d.question}`;
  const statusText = `[${d.answered} of ${d.total} answered]${d.deferred ? " (deferred)" : ""}${d.nextId ? ` next: ${d.nextId}` : ""}`;

  const border = (s: string) => theme.fg("warning", s);
  const pad = (n: number) => " ".repeat(Math.max(0, n));
  const contentLine = (line: string) => `${border("│")} ${line}${pad(innerW - visibleWidth(line))} ${border("│")}`;
  const blankLine = () => `${border("│")}${pad(innerW + 2)}${border("│")}`;

  // Inside the amber border, fenced code blocks need no second fence or indent.
  const inCardMarkdownTheme: MarkdownTheme = {
    ...markdownTheme,
    codeBlockIndent: "",
    codeBlockBorder: () => "",
  };

  const renderMarkdown = (
    text: string,
    defaultTextStyle: { bold?: boolean } | undefined,
    fallback: () => string[],
  ): readonly string[] => {
    try {
      return new Markdown(text, 0, 0, inCardMarkdownTheme, defaultTextStyle).render(innerW);
    } catch {
      return fallback();
    }
  };

  const out: string[] = [];
  out.push(border(`╭${"─".repeat(innerW + 2)}╮`));
  const headerLines = renderMarkdown(headerText, { bold: true }, () =>
    wrapTextWithAnsi(theme.bold(headerText), innerW),
  );
  for (const l of headerLines) out.push(contentLine(l));
  out.push(blankLine());
  const answerLines = renderMarkdown(d.answer, undefined, () => wrapTextWithAnsi(d.answer, innerW));
  for (const l of answerLines) out.push(contentLine(l));
  out.push(blankLine());
  for (const l of wrapTextWithAnsi(theme.fg(d.nextId ? "warning" : "success", statusText), innerW)) out.push(contentLine(l));
  out.push(border(`╰${"─".repeat(innerW + 2)}╯`));
  return out;
}

export class Card implements Component {
  private cachedWidth?: number;
  private cachedLines?: string[];

  constructor(
    private readonly details: AnswerDetails,
    private readonly theme: CardTheme,
    private readonly markdownTheme: MarkdownTheme,
  ) {}

  render(width: number): string[] {
    if (this.cachedLines && this.cachedWidth === width) return this.cachedLines;
    this.cachedWidth = width;
    this.cachedLines = buildCardLines(this.details, this.theme, this.markdownTheme, width);
    return this.cachedLines;
  }

  invalidate(): void {
    this.cachedWidth = undefined;
    this.cachedLines = undefined;
  }
}
