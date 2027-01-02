import html
import re
from pathlib import Path

from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.shared import Inches, Pt, RGBColor
from ebooklib import epub
from reportlab.lib.enums import TA_CENTER, TA_JUSTIFY, TA_LEFT
from reportlab.lib.pagesizes import inch
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import inch as rl_inch
from reportlab.platypus import (
    Image as RLImage,
    PageBreak,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
)

ROOT = Path(__file__).resolve().parent
CHAPTERS_DIR = ROOT / "chapters"
COVER_PATH = ROOT / "cover.jpg"

TITLE = "THE FORBIDDEN TALES"
SUBTITLE = "Ten Legends. Ten Curses. One Forgotten Truth."
EMAIL = "codesheritage@gmail.com"

PROLOGUE_TEXT = """Before kingdoms carved their victories into sandstone, before chroniclers learned to count dynasties on palm leaves, ten guardians stood watch over a truth too dangerous for ordinary history to hold.

This book brings together ten interconnected tales of ancient Indian and world folklore—from the cremation grounds of Ujjayini and the silent courtyards of Bhangarh to the open-sky shrine of Hirapur, the banyan forests of central India, the marble banks of Agra, the limestone depths of Giza, the frozen rim of Roopkund, the sundial wheels of Konark, the white salt flats of Kutch, and a hidden library high above the Spiti gorge.

Where real historical monuments, dates, and archaeological sites appear in these pages, they are treated with respect for documented history and traditional folklore. The supernatural entities, secret chambers, boons, curses, and the overarching mythology of *The Unwritten One* and *The Granth of the Unremembered* are works of original fiction.

Read carefully. Notice the circle divided into ten unequal sections. Remember what each witness paid—and remember that no gift in these pages is ever free."""

COPYRIGHT_TEXT = f"""{TITLE}
{SUBTITLE}

Copyright © 2026
All rights reserved. No part of this publication may be reproduced, stored in a retrieval system, or transmitted in any form or by any means—electronic, mechanical, photocopying, recording, or otherwise—without prior written permission, except for brief quotations in reviews and critical articles.

This is a work of fiction. While inspired by real historical monuments, traditional Indian folklore, and documented archaeological sites, the supernatural events, secret chambers, characters, and overarching mythology are products of the author's imagination.

Author Contact: {EMAIL}
First Edition"""

DEDICATION_TEXT = """For every reader who has ever looked at an ancient stone wall and wondered what history chose to forget."""

ACKNOWLEDGEMENTS_TEXT = """This book owes its atmosphere to the enduring richness of Indian folklore, regional temple traditions, and the architectural wonders that continue to inspire awe across centuries.

Warm thanks to the historians, epigraphists, and field archaeologists whose real-world preservation work keeps our shared heritage alive—and to every reader willing to turn the page after midnight."""

ABOUT_BOOK_TEXT = f"""THE FORBIDDEN TALES weaves ten standalone supernatural mysteries into a single mythic tapestry—exploring the price of memory, the weight of forbidden knowledge, and the consequences of disturbing what ancient guardians sealed away.

Spanning Malwa, Rajasthan, Odisha, central India, Agra, Giza, Uttarakhand, Kutch, and the high Himalayas, each chapter introduces a distinct setting, an irreversible boon and curse, a recurring relic, and an ending revelation that reshapes everything that came before.

For inquiries, permissions, or correspondence: {EMAIL}"""


def load_chapters() -> list[tuple[str, str, str]]:
    files = sorted(CHAPTERS_DIR.glob("*.md"))
    chapters: list[tuple[str, str, str]] = []
    for f in files:
        raw = f.read_text(encoding="utf-8").strip()
        lines = raw.splitlines()
        label = lines[0].lstrip("# ").strip() if lines else f.stem
        subtitle = lines[1].lstrip("# ").strip() if len(lines) > 1 else ""
        body = "\n".join(lines[2:]).strip()
        chapters.append((label, subtitle, body))
    return chapters


def md_inline_to_html(text: str) -> str:
    escaped = html.escape(text)
    escaped = re.sub(r"\*\*(.+?)\*\*", r"<b>\1</b>", escaped)
    escaped = re.sub(r"\*(.+?)\*", r"<i>\1</i>", escaped)
    return escaped


def parse_blocks(body: str) -> list[tuple[str, str]]:
    blocks: list[tuple[str, str]] = []
    para_lines: list[str] = []
    quote_lines: list[str] = []

    def flush_para():
        if para_lines:
            blocks.append(("para", " ".join(para_lines).strip()))
            para_lines.clear()

    def flush_quote():
        if quote_lines:
            blocks.append(("quote", "\n".join(quote_lines).strip()))
            quote_lines.clear()

    for line in body.splitlines():
        s = line.strip()
        if not s:
            flush_para()
            flush_quote()
        elif s == "---":
            flush_para()
            flush_quote()
            blocks.append(("sep", "* * *"))
        elif s.startswith(">"):
            flush_para()
            quote_lines.append(s.lstrip("> ").strip())
        else:
            flush_quote()
            para_lines.append(s)

    flush_para()
    flush_quote()
    return blocks


def build_master_markdown(chapters: list[tuple[str, str, str]]) -> Path:
    parts = [
        f"# {TITLE}\n### {SUBTITLE}\n\n*Author Contact: {EMAIL}*\n\n---\n",
        f"## Copyright\n\n{COPYRIGHT_TEXT}\n\n---\n",
        f"## Dedication\n\n*{DEDICATION_TEXT}*\n\n---\n",
        "## Table of Contents\n\n- Opening Note / Prologue\n"
        + "\n".join(f"- {lbl}: {sub}" for lbl, sub, _ in chapters)
        + "\n- Acknowledgements\n- About the Book\n- Author Contact\n\n---\n",
        f"## Prologue\n\n{PROLOGUE_TEXT}\n\n---\n",
    ]
    for lbl, sub, body in chapters:
        parts.append(f"# {lbl}\n## {sub}\n\n{body}\n\n---\n")
    parts.append(f"## Acknowledgements\n\n{ACKNOWLEDGEMENTS_TEXT}\n\n---\n")
    parts.append(f"## About the Book\n\n{ABOUT_BOOK_TEXT}\n\n---\n")
    parts.append(f"## Author Contact\n\nEmail: {EMAIL}\n")
    out = ROOT / "THE_FORBIDDEN_TALES_MASTER.md"
    out.write_text("\n".join(parts), encoding="utf-8")
    return out


def add_formatted_runs(p, text: str, base_italic: bool = False):
    tokens = re.split(r"(\*\*.*?\*\*|\*.*?\*)", text)
    for tok in tokens:
        if not tok:
            continue
        if tok.startswith("**") and tok.endswith("**"):
            r = p.add_run(tok[2:-2])
            r.bold = True
            r.italic = base_italic
        elif tok.startswith("*") and tok.endswith("*"):
            r = p.add_run(tok[1:-1])
            r.italic = True
        else:
            r = p.add_run(tok)
            r.italic = base_italic


def build_docx(chapters: list[tuple[str, str, str]]) -> Path:
    doc = Document()
    sec = doc.sections[0]
    sec.page_width = Inches(5.5)
    sec.page_height = Inches(8.5)
    sec.top_margin = Inches(0.85)
    sec.bottom_margin = Inches(0.85)
    sec.left_margin = Inches(0.8)
    sec.right_margin = Inches(0.75)

    style = doc.styles["Normal"]
    style.font.name = "Georgia"
    style.font.size = Pt(10.5)

    # Header
    hdr = sec.header.paragraphs[0]
    hdr.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    hr = hdr.add_run(TITLE)
    hr.font.size = Pt(8.5)
    hr.font.color.rgb = RGBColor(120, 120, 120)

    # Cover
    if COVER_PATH.is_file():
        cp = doc.add_paragraph()
        cp.alignment = WD_ALIGN_PARAGRAPH.CENTER
        cp.add_run().add_picture(str(COVER_PATH), width=Inches(3.8))
        doc.add_page_break()

    # Title Page
    tp = doc.add_paragraph()
    tp.alignment = WD_ALIGN_PARAGRAPH.CENTER
    tp.paragraph_format.space_before = Inches(1.8)
    tr = tp.add_run(TITLE)
    tr.bold = True
    tr.font.size = Pt(24)

    sp = doc.add_paragraph()
    sp.alignment = WD_ALIGN_PARAGRAPH.CENTER
    sr = sp.add_run(SUBTITLE)
    sr.italic = True
    sr.font.size = Pt(13)

    ep = doc.add_paragraph()
    ep.alignment = WD_ALIGN_PARAGRAPH.CENTER
    ep.paragraph_format.space_before = Inches(2.2)
    ep.add_run(f"Contact: {EMAIL}").font.size = Pt(10)
    doc.add_page_break()

    # Copyright
    for line in COPYRIGHT_TEXT.splitlines():
        p = doc.add_paragraph(line)
        p.paragraph_format.space_after = Pt(4)
    doc.add_page_break()

    # Dedication
    dp = doc.add_paragraph()
    dp.alignment = WD_ALIGN_PARAGRAPH.CENTER
    dp.paragraph_format.space_before = Inches(2.2)
    dr = dp.add_run(DEDICATION_TEXT)
    dr.italic = True
    doc.add_page_break()

    # TOC
    toc_h = doc.add_paragraph("Table of Contents")
    toc_h.runs[0].bold = True
    toc_h.runs[0].font.size = Pt(16)
    doc.add_paragraph("Prologue")
    for lbl, sub, _ in chapters:
        doc.add_paragraph(f"{lbl} — {sub}")
    doc.add_paragraph("Acknowledgements")
    doc.add_paragraph("About the Book & Author Contact")
    doc.add_page_break()

    # Prologue
    ph = doc.add_paragraph("Prologue")
    ph.runs[0].bold = True
    ph.runs[0].font.size = Pt(16)
    for kind, content in parse_blocks(PROLOGUE_TEXT):
        p = doc.add_paragraph()
        p.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
        add_formatted_runs(p, content)
    doc.add_page_break()

    # Chapters
    for lbl, sub, body in chapters:
        ch_lbl = doc.add_paragraph(lbl)
        ch_lbl.alignment = WD_ALIGN_PARAGRAPH.CENTER
        ch_lbl.runs[0].font.size = Pt(11)
        ch_lbl.runs[0].bold = True

        ch_sub = doc.add_paragraph(sub)
        ch_sub.alignment = WD_ALIGN_PARAGRAPH.CENTER
        ch_sub.paragraph_format.space_after = Pt(18)
        ch_sub.runs[0].font.size = Pt(17)
        ch_sub.runs[0].bold = True

        for kind, content in parse_blocks(body):
            if kind == "sep":
                sp = doc.add_paragraph("* * *")
                sp.alignment = WD_ALIGN_PARAGRAPH.CENTER
                sp.paragraph_format.space_before = Pt(8)
                sp.paragraph_format.space_after = Pt(8)
            elif kind == "quote":
                for qline in content.splitlines():
                    qp = doc.add_paragraph()
                    qp.paragraph_format.left_indent = Inches(0.35)
                    qp.paragraph_format.right_indent = Inches(0.25)
                    qp.paragraph_format.space_after = Pt(4)
                    add_formatted_runs(qp, qline, base_italic=True)
            else:
                p = doc.add_paragraph()
                p.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
                p.paragraph_format.first_line_indent = Inches(0.22)
                p.paragraph_format.space_after = Pt(5)
                add_formatted_runs(p, content)

        doc.add_page_break()

    # Back matter
    for heading, text in [
        ("Acknowledgements", ACKNOWLEDGEMENTS_TEXT),
        ("About the Book", ABOUT_BOOK_TEXT),
        ("Author Contact", f"For inquiries, rights, or reader correspondence:\n{EMAIL}"),
    ]:
        hh = doc.add_paragraph(heading)
        hh.runs[0].bold = True
        hh.runs[0].font.size = Pt(15)
        for p_txt in text.split("\n\n"):
            p = doc.add_paragraph(p_txt)
            p.paragraph_format.space_after = Pt(6)
        doc.add_page_break()

    out = ROOT / "THE_FORBIDDEN_TALES.docx"
    doc.save(str(out))
    return out


def build_pdf(chapters: list[tuple[str, str, str]]) -> tuple[Path, int]:
    # Compact 5.0 x 8.0 inch literary paperback format to keep page count ~200-230 pages
    PAGE_W, PAGE_H = 5.0 * rl_inch, 8.0 * rl_inch
    out = ROOT / "THE_FORBIDDEN_TALES.pdf"

    page_counter = {"count": 0}

    def draw_chrome(canvas, doc_obj):
        page_counter["count"] = max(page_counter["count"], doc_obj.page)
        canvas.saveState()
        canvas.setFont("Times-Roman", 8.5)
        canvas.setFillColorRGB(0.42, 0.42, 0.42)
        if doc_obj.page > 5:
            canvas.drawCentredString(PAGE_W / 2.0, PAGE_H - 0.45 * rl_inch, TITLE)
            canvas.drawCentredString(PAGE_W / 2.0, 0.42 * rl_inch, str(doc_obj.page))
        canvas.restoreState()

    doc = SimpleDocTemplate(
        str(out),
        pagesize=(PAGE_W, PAGE_H),
        leftMargin=0.62 * rl_inch,
        rightMargin=0.62 * rl_inch,
        topMargin=0.68 * rl_inch,
        bottomMargin=0.65 * rl_inch,
        title=TITLE,
        author=EMAIL,
    )

    styles = getSampleStyleSheet()
    st_title = ParagraphStyle("BookTitle", parent=styles["Normal"], fontName="Times-Bold", fontSize=22, leading=26, alignment=TA_CENTER)
    st_sub = ParagraphStyle("BookSub", parent=styles["Normal"], fontName="Times-Italic", fontSize=12, leading=16, alignment=TA_CENTER)
    st_ch_lbl = ParagraphStyle("ChLabel", parent=styles["Normal"], fontName="Times-Bold", fontSize=10, leading=14, alignment=TA_CENTER, spaceAfter=4)
    st_ch_sub = ParagraphStyle("ChSub", parent=styles["Normal"], fontName="Times-Bold", fontSize=16, leading=20, alignment=TA_CENTER, spaceAfter=18)
    st_body = ParagraphStyle("Body", parent=styles["Normal"], fontName="Times-Roman", fontSize=9.5, leading=13.2, alignment=TA_JUSTIFY, firstLineIndent=14, spaceAfter=3.5)
    st_quote = ParagraphStyle("Quote", parent=styles["Normal"], fontName="Times-Italic", fontSize=9.0, leading=12.5, alignment=TA_LEFT, leftIndent=18, rightIndent=14, spaceAfter=4)
    st_sep = ParagraphStyle("Sep", parent=styles["Normal"], fontName="Times-Roman", fontSize=10, leading=14, alignment=TA_CENTER, spaceBefore=6, spaceAfter=6)
    st_plain = ParagraphStyle("Plain", parent=styles["Normal"], fontName="Times-Roman", fontSize=9.5, leading=13.5, alignment=TA_LEFT, spaceAfter=5)

    story = []
    if COVER_PATH.is_file():
        story.append(Spacer(1, 0.2 * rl_inch))
        story.append(RLImage(str(COVER_PATH), width=3.5 * rl_inch, height=5.25 * rl_inch))
        story.append(PageBreak())

    story.append(Spacer(1, 2.0 * rl_inch))
    story.append(Paragraph(TITLE, st_title))
    story.append(Spacer(1, 0.15 * rl_inch))
    story.append(Paragraph(SUBTITLE, st_sub))
    story.append(Spacer(1, 2.2 * rl_inch))
    story.append(Paragraph(f"Author Contact: {EMAIL}", ParagraphStyle("Contact", parent=st_plain, alignment=TA_CENTER)))
    story.append(PageBreak())

    for line in COPYRIGHT_TEXT.splitlines():
        story.append(Paragraph(html.escape(line) if line else "&nbsp;", st_plain))
    story.append(PageBreak())

    story.append(Spacer(1, 2.2 * rl_inch))
    story.append(Paragraph(f"<i>{html.escape(DEDICATION_TEXT)}</i>", ParagraphStyle("Ded", parent=st_plain, alignment=TA_CENTER)))
    story.append(PageBreak())

    story.append(Paragraph("TABLE OF CONTENTS", st_ch_sub))
    story.append(Paragraph("Prologue", st_plain))
    for lbl, sub, _ in chapters:
        story.append(Paragraph(f"{html.escape(lbl)} — {html.escape(sub)}", st_plain))
    story.append(Paragraph("Acknowledgements", st_plain))
    story.append(Paragraph("About the Book &amp; Author Contact", st_plain))
    story.append(PageBreak())

    story.append(Paragraph("PROLOGUE", st_ch_sub))
    for _, content in parse_blocks(PROLOGUE_TEXT):
        story.append(Paragraph(md_inline_to_html(content), st_body))
    story.append(PageBreak())

    for lbl, sub, body in chapters:
        story.append(Spacer(1, 0.35 * rl_inch))
        story.append(Paragraph(html.escape(lbl), st_ch_lbl))
        story.append(Paragraph(html.escape(sub), st_ch_sub))
        for kind, content in parse_blocks(body):
            if kind == "sep":
                story.append(Paragraph("* * *", st_sep))
            elif kind == "quote":
                for ql in content.splitlines():
                    story.append(Paragraph(md_inline_to_html(ql), st_quote))
            else:
                story.append(Paragraph(md_inline_to_html(content), st_body))
        story.append(PageBreak())

    for heading, text in [
        ("ACKNOWLEDGEMENTS", ACKNOWLEDGEMENTS_TEXT),
        ("ABOUT THE BOOK", ABOUT_BOOK_TEXT),
        ("AUTHOR CONTACT", f"For inquiries, rights, or reader correspondence:\n{EMAIL}"),
    ]:
        story.append(Paragraph(heading, st_ch_sub))
        for p_txt in text.split("\n\n"):
            story.append(Paragraph(md_inline_to_html(p_txt).replace("\n", "<br/>"), st_plain))
        story.append(PageBreak())

    doc.build(story, onFirstPage=draw_chrome, onLaterPages=draw_chrome)
    return out, page_counter["count"]


def build_epub(chapters: list[tuple[str, str, str]]) -> Path:
    book = epub.EpubBook()
    book.set_identifier("asmanjas-the-forbidden-tales-001")
    book.set_title(TITLE)
    book.set_language("en")
    book.add_author(EMAIL)

    if COVER_PATH.is_file():
        book.set_cover("cover.jpg", COVER_PATH.read_bytes())

    css = epub.EpubItem(
        uid="style_nav",
        file_name="style/nav.css",
        media_type="text/css",
        content=(
            "body { font-family: Georgia, serif; line-height: 1.65; margin: 1em; }\n"
            "h1, h2 { text-align: center; }\n"
            "p { text-indent: 1.2em; margin: 0.45em 0; text-align: justify; }\n"
            "blockquote { font-style: italic; margin: 0.8em 1.5em; }\n"
            ".sep { text-align: center; text-indent: 0; margin: 1em 0; }\n"
        ),
    )
    book.add_item(css)

    spine_items = ["nav"]
    toc_items = []

    def make_page(uid: str, fname: str, title: str, html_body: str):
        c = epub.EpubHtml(title=title, file_name=fname, lang="en")
        c.content = f"<html><body>{html_body}</body></html>"
        c.add_item(css)
        book.add_item(c)
        spine_items.append(c)
        toc_items.append(c)

    make_page(
        "front",
        "front.xhtml",
        "Title & Copyright",
        f"<h1>{TITLE}</h1><h2>{SUBTITLE}</h2><p>{COPYRIGHT_TEXT.replace(chr(10), '<br/>')}</p><p><i>{DEDICATION_TEXT}</i></p>",
    )
    make_page(
        "prologue",
        "prologue.xhtml",
        "Prologue",
        "<h1>Prologue</h1>"
        + "".join(f"<p>{md_inline_to_html(c)}</p>" for _, c in parse_blocks(PROLOGUE_TEXT)),
    )

    for idx, (lbl, sub, body) in enumerate(chapters, start=1):
        chunks = [f"<h2>{html.escape(lbl)}</h2><h1>{html.escape(sub)}</h1>"]
        for kind, content in parse_blocks(body):
            if kind == "sep":
                chunks.append("<p class='sep'>* * *</p>")
            elif kind == "quote":
                inner = "<br/>".join(md_inline_to_html(q) for q in content.splitlines())
                chunks.append(f"<blockquote>{inner}</blockquote>")
            else:
                chunks.append(f"<p>{md_inline_to_html(content)}</p>")
        make_page(f"ch_{idx:02d}", f"ch_{idx:02d}.xhtml", f"{lbl}: {sub}", "".join(chunks))

    make_page(
        "back",
        "back.xhtml",
        "Acknowledgements & Contact",
        f"<h1>Acknowledgements</h1><p>{ACKNOWLEDGEMENTS_TEXT.replace(chr(10), '<br/>')}</p>"
        f"<h1>About the Book</h1><p>{ABOUT_BOOK_TEXT.replace(chr(10), '<br/>')}</p>"
        f"<h1>Author Contact</h1><p>{EMAIL}</p>",
    )

    book.toc = tuple(toc_items)
    book.add_item(epub.EpubNcx())
    book.add_item(epub.EpubNav())
    book.spine = spine_items

    out = ROOT / "THE_FORBIDDEN_TALES.epub"
    epub.write_epub(str(out), book)
    return out


def main():
    chapters = load_chapters()
    total_words = sum(len(body.split()) for _, _, body in chapters)
    md_path = build_master_markdown(chapters)
    docx_path = build_docx(chapters)
    pdf_path, pdf_pages = build_pdf(chapters)
    epub_path = build_epub(chapters)
    print(f"Chapters: {len(chapters)}")
    print(f"Total chapter words: {total_words}")
    print(f"Master MD: {md_path}")
    print(f"DOCX: {docx_path}")
    print(f"PDF: {pdf_path} ({pdf_pages} pages)")
    print(f"EPUB: {epub_path}")


if __name__ == "__main__":
    main()
