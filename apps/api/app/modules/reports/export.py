"""CSV and ReportLab PDF presenters for structured report payloads (module 09, task 1.3)."""

from __future__ import annotations

import csv
import io
from xml.sax.saxutils import escape

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from app.modules.reports.service import ReportData

#: Cap PDF export rows in v1.0 to keep memory bounded (design.md).
PDF_MAX_ROWS = 2000


def render_csv(data: ReportData) -> bytes:
    """Serialize ``data`` into a UTF-8 CSV document."""
    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow([col.label for col in data.columns])
    for row in data.rows:
        writer.writerow(
            ["" if row.get(col.key) is None else str(row.get(col.key)) for col in data.columns]
        )
    if data.disclaimer:
        writer.writerow([])
        writer.writerow(["Catatan", data.disclaimer])
    return buffer.getvalue().encode("utf-8")


def render_pdf(data: ReportData) -> bytes:
    """Render ``data`` into a clean landscape A4 PDF via ReportLab."""
    buffer = io.BytesIO()
    page_width, _page_height = landscape(A4)
    margin = 14 * mm
    usable_width = page_width - (2 * margin)

    doc = SimpleDocTemplate(
        buffer,
        pagesize=landscape(A4),
        leftMargin=margin,
        rightMargin=margin,
        topMargin=margin,
        bottomMargin=margin,
        title=data.title,
        author=data.company_name or "AssetTrack",
    )

    styles = getSampleStyleSheet()
    company_style = ParagraphStyle(
        "ReportCompany",
        parent=styles["Normal"],
        fontName="Helvetica-Bold",
        fontSize=9,
        textColor=colors.HexColor("#475569"),
        spaceAfter=2,
    )
    title_style = ParagraphStyle(
        "ReportTitle",
        parent=styles["Heading1"],
        fontName="Helvetica-Bold",
        fontSize=15,
        leading=19,
        textColor=colors.HexColor("#0F172A"),
        spaceAfter=4,
    )
    meta_style = ParagraphStyle(
        "ReportMeta",
        parent=styles["Normal"],
        fontName="Helvetica",
        fontSize=8.5,
        leading=12,
        textColor=colors.HexColor("#475569"),
        spaceAfter=6,
    )
    header_cell_style = ParagraphStyle(
        "TableHeaderCell",
        parent=styles["Normal"],
        fontName="Helvetica-Bold",
        fontSize=8,
        leading=10,
        textColor=colors.white,
    )
    body_cell_style = ParagraphStyle(
        "TableBodyCell",
        parent=styles["Normal"],
        fontName="Helvetica",
        fontSize=7.5,
        leading=10,
        textColor=colors.HexColor("#1E293B"),
    )
    body_right_style = ParagraphStyle(
        "TableBodyCellRight",
        parent=body_cell_style,
        alignment=2,  # RIGHT
    )
    disclaimer_style = ParagraphStyle(
        "ReportDisclaimer",
        parent=styles["Normal"],
        fontName="Helvetica-Oblique",
        fontSize=7.5,
        leading=10,
        textColor=colors.HexColor("#64748B"),
        spaceBefore=8,
    )

    story: list = []
    if data.company_name:
        story.append(Paragraph(escape(data.company_name), company_style))
    story.append(Paragraph(escape(data.title), title_style))

    printed_at = data.generated_at.strftime("%Y-%m-%d %H:%M UTC")
    meta_text = f"Tanggal cetak: {printed_at}  |  Filter aktif: {escape(data.filter_summary)}"
    story.append(Paragraph(meta_text, meta_style))

    if data.summary:
        summary_text = "  |  ".join(
            f"<b>{escape(m.label)}:</b> {escape(m.value)}" for m in data.summary
        )
        story.append(Paragraph(summary_text, meta_style))
    story.append(Spacer(1, 4))

    rows_to_render = data.rows[:PDF_MAX_ROWS]
    col_count = max(len(data.columns), 1)
    col_width = usable_width / col_count

    table_data: list[list] = [
        [Paragraph(escape(col.label), header_cell_style) for col in data.columns]
    ]
    if rows_to_render:
        for row in rows_to_render:
            cells = []
            for col in data.columns:
                raw_val = row.get(col.key)
                text_val = "" if raw_val is None else str(raw_val)
                cell_style = body_right_style if col.align == "right" else body_cell_style
                cells.append(Paragraph(escape(text_val), cell_style))
            table_data.append(cells)
    else:
        table_data.append(
            [Paragraph("Tidak ada data sesuai filter.", body_cell_style)] + [""] * (col_count - 1)
        )

    table = Table(table_data, colWidths=[col_width] * col_count, repeatRows=1)
    table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1E3A8A")),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#F8FAFC")]),
                ("GRID", (0, 0), (-1, -1), 0.35, colors.HexColor("#CBD5E1")),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("LEFTPADDING", (0, 0), (-1, -1), 4),
                ("RIGHTPADDING", (0, 0), (-1, -1), 4),
                ("TOPPADDING", (0, 0), (-1, -1), 4),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
            ]
        )
    )
    story.append(table)

    if len(data.rows) > PDF_MAX_ROWS:
        story.append(
            Paragraph(
                f"Menampilkan {PDF_MAX_ROWS} dari {len(data.rows)} baris pertama.",
                disclaimer_style,
            )
        )
    if data.disclaimer:
        story.append(Paragraph(escape(data.disclaimer), disclaimer_style))

    doc.build(story)
    return buffer.getvalue()


def export_filename(data: ReportData, ext: str) -> str:
    stamp = data.generated_at.strftime("%Y%m%d")
    return f"assettrack-{data.report_type.value}-{stamp}.{ext}"


__all__ = ["PDF_MAX_ROWS", "export_filename", "render_csv", "render_pdf"]
