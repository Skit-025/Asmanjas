import html
import io
import uuid
import zipfile
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.core.errors import NotFound
from app.models.book import Book
from app.models.publication import PublishedEdition
from app.models.user import User


def _extract_paragraphs(node: Any) -> list[str]:
    if not isinstance(node, dict):
        return []
    node_type = node.get("type")
    if node_type in ("paragraph", "heading", "blockquote"):
        texts: list[str] = []
        for child in node.get("content", []) or []:
            if isinstance(child, dict) and isinstance(child.get("text"), str):
                texts.append(child["text"])
        line = "".join(texts).strip()
        return [line] if line else []
    paragraphs: list[str] = []
    for child in node.get("content", []) or []:
        paragraphs.extend(_extract_paragraphs(child))
    return paragraphs


def _load_exportable_book(
    db: Session, book_id: uuid.UUID, requester_id: uuid.UUID | None
) -> tuple[str, str, list[tuple[int, str, list[str]]]]:
    edition = db.scalar(
        select(PublishedEdition)
        .where(PublishedEdition.book_id == book_id)
        .order_by(PublishedEdition.version.desc())
        .limit(1)
    )
    if edition is not None:
        chapters = [
            (
                int(ch["position"]),
                str(ch["title"]),
                _extract_paragraphs(ch.get("content")),
            )
            for ch in edition.snapshot.get("chapters", [])
        ]
        return edition.title, edition.author_name, chapters

    if requester_id is None:
        raise NotFound("Book not found")

    book = db.scalar(
        select(Book)
        .where(Book.id == book_id, Book.owner_id == requester_id)
        .options(selectinload(Book.chapters))
    )
    if book is None:
        raise NotFound("Book not found")
    author = db.get(User, book.owner_id)
    author_name = author.name if author else "Unknown"
    chapters = [
        (ch.position, ch.title, _extract_paragraphs(ch.content))
        for ch in book.chapters
    ]
    return book.title, author_name, chapters


def export_txt(
    db: Session, book_id: uuid.UUID, requester_id: uuid.UUID | None
) -> tuple[str, bytes]:
    title, author, chapters = _load_exportable_book(db, book_id, requester_id)
    lines = [title, f"By {author}", "=" * len(title), ""]
    for pos, ch_title, paras in chapters:
        lines.append(f"Chapter {pos}: {ch_title}")
        lines.append("-" * (len(ch_title) + 12))
        lines.extend(paras)
        lines.append("")
    return title, "\n".join(lines).encode("utf-8")


def export_epub(
    db: Session, book_id: uuid.UUID, requester_id: uuid.UUID | None
) -> tuple[str, bytes]:
    title, author, chapters = _load_exportable_book(db, book_id, requester_id)
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr(
            "mimetype",
            "application/epub+zip",
            compress_type=zipfile.ZIP_STORED,
        )
        zf.writestr(
            "META-INF/container.xml",
            '<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>',
        )
        manifest_items: list[str] = []
        spine_items: list[str] = []
        for idx, (pos, ch_title, paras) in enumerate(chapters, start=1):
            fname = f"chapter_{idx}.xhtml"
            body_html = "".join(f"<p>{html.escape(p)}</p>" for p in paras)
            xhtml = (
                '<?xml version="1.0" encoding="utf-8"?>'
                '<html xmlns="http://www.w3.org/1999/xhtml"><head>'
                f"<title>{html.escape(ch_title)}</title></head><body>"
                f"<h1>Chapter {pos}: {html.escape(ch_title)}</h1>{body_html}</body></html>"
            )
            zf.writestr(f"OEBPS/{fname}", xhtml)
            manifest_items.append(
                f'<item id="ch{idx}" href="{fname}" media-type="application/xhtml+xml"/>'
            )
            spine_items.append(f'<itemref idref="ch{idx}"/>')

        opf = (
            '<?xml version="1.0" encoding="utf-8"?>'
            '<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid">'
            '<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">'
            f'<dc:identifier id="uid">{book_id}</dc:identifier>'
            f"<dc:title>{html.escape(title)}</dc:title>"
            f"<dc:creator>{html.escape(author)}</dc:creator>"
            "<dc:language>en</dc:language></metadata>"
            f"<manifest>{''.join(manifest_items)}</manifest>"
            f"<spine>{''.join(spine_items)}</spine></package>"
        )
        zf.writestr("OEBPS/content.opf", opf)

    return title, buf.getvalue()


def export_pdf(
    db: Session, book_id: uuid.UUID, requester_id: uuid.UUID | None
) -> tuple[str, bytes]:
    """Build a minimal valid single/multi-line PDF document from book chapters."""
    title, author, chapters = _load_exportable_book(db, book_id, requester_id)
    text_lines = [title, f"By {author}", ""]
    for pos, ch_title, paras in chapters:
        text_lines.append(f"Chapter {pos}: {ch_title}")
        for p in paras:
            text_lines.append(p[:90])
        text_lines.append("")

    def _pdf_escape(s: str) -> str:
        return s.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")

    stream_cmds = ["BT", "/F1 11 Tf", "50 760 Td", "14 TL"]
    for line in text_lines[:45]:
        stream_cmds.append(f"({_pdf_escape(line)}) Tj T*")
    stream_cmds.append("ET")
    stream_data = "\n".join(stream_cmds).encode("latin-1", errors="replace")

    objects = [
        b"1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n",
        b"2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n",
        b"3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj\n",
        f"4 0 obj << /Length {len(stream_data)} >> stream\n".encode("ascii")
        + stream_data
        + b"\nendstream endobj\n",
        b"5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Times-Roman >> endobj\n",
    ]
    buf = io.BytesIO()
    buf.write(b"%PDF-1.4\n")
    offsets: list[int] = []
    for obj in objects:
        offsets.append(buf.tell())
        buf.write(obj)
    xref_pos = buf.tell()
    buf.write(f"xref\n0 {len(objects) + 1}\n0000000000 65535 f \n".encode("ascii"))
    for off in offsets:
        buf.write(f"{off:010d} 00000 n \n".encode("ascii"))
    buf.write(
        f"trailer << /Size {len(objects) + 1} /Root 1 0 R >>\nstartxref\n{xref_pos}\n%%EOF\n".encode(
            "ascii"
        )
    )
    return title, buf.getvalue()
