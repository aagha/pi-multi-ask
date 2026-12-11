#!/usr/bin/env python3
"""Render the answer-card demo to a PNG, for the README."""
import subprocess
import os

from PIL import Image, ImageDraw, ImageFont

# One Dark-ish terminal palette.
BG = (30, 30, 30)          # #1e1e1e
TEXT = (212, 212, 212)     # #d4d4d4
HEADER = (255, 255, 255)   # white
YELLOW = (229, 192, 123)   # #e5c07b  (warning / border)
GREEN = (152, 195, 121)    # #98c379  (success / final)

FONT_SIZE = 16
PAD_X = 28
PAD_Y = 24
CARD_GAP = 18


def find_font(bold: bool) -> str:
    name = "DejaVuSansMono-Bold" if bold else "DejaVuSansMono"
    try:
        out = subprocess.check_output(
            ["fc-match", "-f", "%{file}", name], text=True
        ).strip()
        if out and os.path.exists(out):
            return out
    except Exception:
        pass
    base = "/usr/share/fonts/truetype/dejavu/"
    path = os.path.join(base, name + ".ttf")
    return path if os.path.exists(path) else os.path.join(base, "DejaVuSansMono.ttf")


def main() -> None:
    regular = ImageFont.truetype(find_font(False), FONT_SIZE)
    bold = ImageFont.truetype(find_font(True), FONT_SIZE)
    char_w = regular.getlength(" ")
    line_h = int(FONT_SIZE * 1.5)

    cards = [
        ("q1 · which dir are we working in?", "/home/aagha/code/claude", "[1 of 3 answered] next: q2", "next"),
        ("q2 · what port does urlshort bind?", "127.0.0.1:8183", "[2 of 3 answered] next: q3", "next"),
        ("q3 · which unit restarts it?", "urlshort.service", "[3 of 3 answered]", "final"),
    ]

    # Build each card as a list of (x-segments) lines. A segment is
    # (text, color_role, bold). Roles: border, header, text, next, final.
    def card_lines(header: str, answer: str, status: str, status_role: str):
        inner = max(len(header), len(status), max(len(l) for l in answer.split("\n")))
        b = ("border",)
        seg = lambda t, role, bd=False: (t, role, bd)
        top = [(f"╭{'─' * (inner + 2)}╮", "border", False)]
        lines = [top]
        lines.append([seg("│", "border"), seg(" ", "text"), seg(header, "header", True),
                      seg(" " * (inner - len(header)), "text"), seg(" ", "text"), seg("│", "border")])
        lines.append([seg("│", "border"), seg(" " * (inner + 2), "text"), seg("│", "border")])
        for l in answer.split("\n"):
            lines.append([seg("│", "border"), seg(" ", "text"), seg(l, "text"),
                          seg(" " * (inner - len(l)), "text"), seg(" ", "text"), seg("│", "border")])
        lines.append([seg("│", "border"), seg(" " * (inner + 2), "text"), seg("│", "border")])
        lines.append([seg("│", "border"), seg(" ", "text"), seg(status, status_role),
                      seg(" " * (inner - len(status)), "text"), seg(" ", "text"), seg("│", "border")])
        lines.append([(f"╰{'─' * (inner + 2)}╯", "border", False)])
        return lines

    all_lines = [card_lines(h, a, s, st) for h, a, s, st in cards]

    max_line_chars = max(
        sum(len(t) for t, _, _ in line)
        for card in all_lines
        for line in card
    )
    width = int(max_line_chars * char_w + PAD_X * 2)

    total_lines = sum(len(c) for c in all_lines) + len(all_lines) - 1  # gaps between cards
    height = PAD_Y * 2 + total_lines * line_h + (len(all_lines) - 1) * CARD_GAP

    img = Image.new("RGB", (width, height), BG)
    draw = ImageDraw.Draw(img)

    colors = {
        "border": YELLOW,
        "header": HEADER,
        "text": TEXT,
        "next": YELLOW,
        "final": GREEN,
    }

    y = PAD_Y
    for card in all_lines:
        for line in card:
            x = PAD_X
            for text, role, is_bold in line:
                f = bold if is_bold else regular
                draw.text((x, y), text, font=f, fill=colors[role])
                x += f.getlength(text)
            y += line_h
        y += CARD_GAP

    out = os.path.join(os.path.dirname(__file__), "..", "assets", "cards.png")
    os.makedirs(os.path.dirname(out), exist_ok=True)
    img.save(out)
    print(f"wrote {os.path.abspath(out)} ({width}x{height})")


if __name__ == "__main__":
    main()
