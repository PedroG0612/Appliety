"""PDF (ReportLab) and Excel (openpyxl) exports for the admin panel."""
from __future__ import annotations

import io
from datetime import datetime

from django.utils import timezone
from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

BRAND = "#0052DC"


def _fmt(value):
    if isinstance(value, datetime):
        return timezone.localtime(value).strftime("%d/%m/%Y %H:%M")
    if value is None:
        return ""
    if isinstance(value, bool):
        return "Sim" if value else "Não"
    return value


def to_xlsx(title: str, headers: list[str], rows: list[list]) -> bytes:
    wb = Workbook()
    ws = wb.active
    ws.title = title[:31]
    ws.append(headers)
    for cell in ws[1]:
        cell.font = Font(bold=True, color="FFFFFF")
        cell.fill = PatternFill("solid", fgColor=BRAND.lstrip("#"))
        cell.alignment = Alignment(vertical="center")
    for row in rows:
        ws.append([_fmt(v) for v in row])
    for i, header in enumerate(headers, start=1):
        width = max([len(str(header))] + [len(str(_fmt(r[i - 1]))) for r in rows[:500]]) + 2
        ws.column_dimensions[get_column_letter(i)].width = min(width, 60)
    ws.freeze_panes = "A2"
    buffer = io.BytesIO()
    wb.save(buffer)
    return buffer.getvalue()


def to_pdf(title: str, headers: list[str], rows: list[list]) -> bytes:
    buffer = io.BytesIO()
    doc = SimpleDocTemplate(buffer, pagesize=landscape(A4), leftMargin=12 * mm, rightMargin=12 * mm,
                            topMargin=12 * mm, bottomMargin=12 * mm, title=f"Appliety — {title}")
    styles = getSampleStyleSheet()
    cell = styles["BodyText"].clone("cell", fontSize=7.5, leading=9)
    head = styles["BodyText"].clone("head", fontSize=8, leading=10, textColor=colors.white, fontName="Helvetica-Bold")
    story = [
        Paragraph(f"<font color='{BRAND}'><b>appliety</b></font> — {title}", styles["Title"]),
        Paragraph(f"Gerado em {timezone.localtime().strftime('%d/%m/%Y %H:%M')} · {len(rows)} registro(s)", styles["Normal"]),
        Spacer(1, 6 * mm),
    ]
    data = [[Paragraph(h, head) for h in headers]] + [[Paragraph(str(_fmt(v))[:300], cell) for v in r] for r in rows]
    table = Table(data, repeatRows=1)
    table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor(BRAND)),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#F1F5FF")]),
        ("GRID", (0, 0), (-1, -1), 0.25, colors.HexColor("#DEE6F5")),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
    ]))
    story.append(table)
    doc.build(story)
    return buffer.getvalue()
