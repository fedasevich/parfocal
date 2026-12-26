import html
import io
import zipfile
from datetime import UTC, datetime
from typing import Any

import docx
import docx.oxml as oxml
from docx.enum.section import WD_ORIENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml.ns import qn
from docx.shared import Inches, Mm, Pt, RGBColor

from parfocal_api.evaluation_paper import (
    ANSWER_WORDS,
    Bars,
    ChangeRows,
    Empty,
    Figure,
    Lead,
    Letterhead,
    Lines,
    Matrix,
    Note,
    ObjectsTable,
    Paper,
    Part,
    Picture,
    Section,
    Sheet,
    Table,
    Tiles,
)
from parfocal_api.report_style import compile_options
from parfocal_common.report_blocks import ReportFormat

DRAFT_CREATED = datetime(2000, 1, 1, tzinfo=UTC)
INK_RGB = RGBColor(0x11, 0x11, 0x11)
DIM_RGB = RGBColor(0x55, 0x55, 0x55)
FAINT_RGB = RGBColor(0x66, 0x66, 0x66)
FOOT_RGB = RGBColor(0x6B, 0x6B, 0x6B)
ACCENT_RGB = RGBColor(0x0F, 0x76, 0x6E)
ANSWER_RGB = {
    "agree": RGBColor(0x1F, 0x7A, 0x3A),
    "disagree": RGBColor(0xB4, 0x23, 0x18),
    "unsure": RGBColor(0x9A, 0x64, 0x00),
}
ANSWER_HEX = {"agree": "#1f7a3a", "disagree": "#b42318", "unsure": "#9a6400"}
FONT_SANS = "IBM Plex Sans"
FONT_MONO = "IBM Plex Mono"


make_oxml: Any = vars(oxml)["OxmlElement"]


def png_of(svg: str) -> bytes:
    from parfocal_api.evaluation_exports import typst_module

    source = (
        "#set page(width: auto, height: auto, margin: 0pt)\n"
        '#image(bytes(sys.inputs.svg), format: "svg", width: 400pt)'
    )
    return typst_module().compile(
        source.encode(), format="png", ppi=216.0, sys_inputs={"svg": svg}, **compile_options()
    )


def shade_cell(cell: Any, fill_hex: str) -> None:
    properties = cell._tc.get_or_add_tcPr()
    shading = make_oxml("w:shd")
    shading.set(qn("w:val"), "clear")
    shading.set(qn("w:color"), "auto")
    shading.set(qn("w:fill"), fill_hex.lstrip("#"))
    properties.append(shading)


def add_run(
    paragraph: Any,
    text: str,
    *,
    size: float = 10.0,
    bold: bool = False,
    mono: bool = False,
    color: RGBColor = INK_RGB,
) -> Any:
    run = paragraph.add_run(text)
    run.bold = bold
    run.font.name = FONT_MONO if mono else FONT_SANS
    run.font.size = Pt(size)
    run.font.color.rgb = color
    return run


def styled_paragraph(
    container: Any,
    text: str = "",
    *,
    size: float = 10.0,
    bold: bool = False,
    mono: bool = False,
    color: RGBColor = INK_RGB,
    space_before: float = 0.0,
    space_after: float = 3.0,
    align: WD_ALIGN_PARAGRAPH | None = None,
) -> Any:
    paragraph = container.add_paragraph()
    paragraph.paragraph_format.space_before = Pt(space_before)
    paragraph.paragraph_format.space_after = Pt(space_after)
    if align is not None:
        paragraph.alignment = align
    if text:
        add_run(paragraph, text, size=size, bold=bold, mono=mono, color=color)
    return paragraph


def write_cell(
    cell: Any,
    text: str,
    *,
    size: float = 8.5,
    bold: bool = False,
    mono: bool = False,
    color: RGBColor = INK_RGB,
    align: WD_ALIGN_PARAGRAPH | None = None,
    fill: str | None = None,
) -> None:
    cell.text = ""
    paragraph = cell.paragraphs[0]
    paragraph.paragraph_format.space_before = Pt(2)
    paragraph.paragraph_format.space_after = Pt(2)
    if align is not None:
        paragraph.alignment = align
    add_run(paragraph, text, size=size, bold=bold, mono=mono, color=color)
    if fill is not None:
        shade_cell(cell, fill)


def add_docx_letterhead(document: Any, head: Letterhead, watermark: str | None) -> None:
    if watermark:
        styled_paragraph(
            document,
            watermark,
            size=9.0,
            bold=True,
            color=DIM_RGB,
            space_after=4.0,
        )
    table = document.add_table(rows=1, cols=2)
    left, right = table.rows[0].cells
    left.text = ""
    first = left.paragraphs[0]
    first.paragraph_format.space_after = Pt(1)
    add_run(first, f"[{head.lab_short}] ", size=9.5, bold=True, color=ACCENT_RGB)
    add_run(first, head.lab_name, size=11.0, bold=True)
    styled_paragraph(left, head.kind, size=8.0, color=DIM_RGB, space_after=2.0)

    right.text = ""
    title_par = right.paragraphs[0]
    title_par.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    title_par.paragraph_format.space_after = Pt(1)
    add_run(title_par, head.title, size=15.0, bold=True)
    for line in head.lines:
        styled_paragraph(
            right,
            line,
            size=8.0,
            color=DIM_RGB,
            space_after=1.0,
            align=WD_ALIGN_PARAGRAPH.RIGHT,
        )


def add_docx_facts(document: Any, facts: tuple[tuple[str, str], ...]) -> None:
    if not facts:
        return
    rows_count = (len(facts) + 2) // 3
    table = document.add_table(rows=rows_count, cols=3)
    for index, (label, value) in enumerate(facts):
        cell = table.rows[index // 3].cells[index % 3]
        cell.text = ""
        top = cell.paragraphs[0]
        top.paragraph_format.space_before = Pt(2)
        top.paragraph_format.space_after = Pt(1)
        add_run(top, label, size=7.5, color=FAINT_RGB)
        styled_paragraph(cell, value, size=10.0, bold=True, space_after=3.0)


def add_docx_part(document: Any, part: Part) -> None:
    match part:
        case Tiles():
            if not part.tiles:
                return
            cols = min(5, len(part.tiles))
            rows_count = (len(part.tiles) + cols - 1) // cols
            table = document.add_table(rows=rows_count, cols=cols)
            for index, (value, label, interval) in enumerate(part.tiles):
                cell = table.rows[index // cols].cells[index % cols]
                cell.text = ""
                top = cell.paragraphs[0]
                top.paragraph_format.space_before = Pt(3)
                top.paragraph_format.space_after = Pt(1)
                add_run(top, value, size=14.0, bold=True, mono=True)
                if interval:
                    styled_paragraph(
                        cell, interval, size=7.5, mono=True, color=DIM_RGB, space_after=1.0
                    )
                styled_paragraph(cell, label, size=7.5, color=DIM_RGB, space_after=3.0)
                shade_cell(cell, "#fafafa")
        case Table():
            table = document.add_table(rows=len(part.rows) + 1, cols=len(part.head))
            for col, heading in enumerate(part.head):
                write_cell(table.rows[0].cells[col], heading, bold=True, fill="#f3f2ee")
            for row_index, row in enumerate(part.rows, start=1):
                for col, text in enumerate(row):
                    mono = col == 0 and part.mono_first
                    write_cell(table.rows[row_index].cells[col], text, bold=mono, mono=mono)
        case ObjectsTable():
            headers = ("ID", "Slide", "Object", *part.people)
            table = document.add_table(rows=len(part.rows) + 1, cols=len(headers))
            for col, heading in enumerate(headers):
                write_cell(table.rows[0].cells[col], heading, bold=True, fill="#f3f2ee")
            for row_index, (object_id, slide, what, answers) in enumerate(part.rows, start=1):
                cells = table.rows[row_index].cells
                write_cell(cells[0], object_id, bold=True, mono=True)
                write_cell(cells[1], slide)
                write_cell(cells[2], what)
                for offset, answer in enumerate(answers):
                    write_cell(
                        cells[3 + offset],
                        ANSWER_WORDS.get(answer, answer),
                        bold=True,
                        color=ANSWER_RGB.get(answer, INK_RGB),
                    )
        case Matrix():
            styled_paragraph(
                document,
                "The AI said (rows) against Consensus of the reviewers (columns)",
                size=7.5,
                bold=True,
                color=DIM_RGB,
                space_after=2.0,
            )
            cols = len(part.classes) + 1
            table = document.add_table(rows=len(part.classes) + 1, cols=cols)
            write_cell(table.rows[0].cells[0], "", bold=True)
            for index, name in enumerate(part.classes, start=1):
                write_cell(
                    table.rows[0].cells[index],
                    name,
                    color=DIM_RGB,
                    align=WD_ALIGN_PARAGRAPH.CENTER,
                )
            for row_index, (name, counts) in enumerate(
                zip(part.classes, part.counts, strict=True), start=1
            ):
                cells = table.rows[row_index].cells
                write_cell(cells[0], name, color=DIM_RGB, align=WD_ALIGN_PARAGRAPH.RIGHT)
                for col_index, count in enumerate(counts, start=1):
                    diagonal = row_index == col_index
                    write_cell(
                        cells[col_index],
                        str(count),
                        bold=diagonal,
                        align=WD_ALIGN_PARAGRAPH.CENTER,
                        fill="#c8daf7" if diagonal else "#eef3fb",
                    )
            styled_paragraph(document, part.caption, size=7.5, color=FAINT_RGB, space_before=2.0)
        case Bars():
            if part.heading:
                styled_paragraph(document, part.heading, size=9.0, bold=True, space_after=2.0)
            table = document.add_table(rows=len(part.rows), cols=2)
            for row_index, (label, count) in enumerate(part.rows):
                write_cell(table.rows[row_index].cells[0], label)
                write_cell(
                    table.rows[row_index].cells[1],
                    str(count),
                    mono=True,
                    align=WD_ALIGN_PARAGRAPH.RIGHT,
                )
        case Lead():
            said = [styled_paragraph(document, part.text, size=12.0, bold=True, space_after=3.0)]
            if part.under:
                said.append(styled_paragraph(document, part.under, size=7.5, color=FAINT_RGB))
            for paragraph in said:
                paragraph.paragraph_format.keep_with_next = True
        case Picture():
            document.add_picture(io.BytesIO(png_of(part.svg)), width=Mm(160))
            document.paragraphs[-1].paragraph_format.keep_with_next = True
        case Lines():
            for line in part.lines:
                styled_paragraph(document, line, size=9.5, space_after=max(2.0, float(part.gap)))
        case Note():
            styled_paragraph(document, part.text, size=7.5, color=FAINT_RGB, space_before=2.0)
        case Empty():
            table = document.add_table(rows=1, cols=1)
            write_cell(table.rows[0].cells[0], part.text, size=9.0, color=DIM_RGB, fill="#f6f4ef")
        case Figure():
            table = document.add_table(rows=1, cols=1)
            write_cell(
                table.rows[0].cells[0],
                "Slide figure",
                size=8.5,
                color=DIM_RGB,
                align=WD_ALIGN_PARAGRAPH.CENTER,
                fill="#eeeeee",
            )
            if part.caption:
                styled_paragraph(
                    document, part.caption, size=7.5, color=FAINT_RGB, space_before=2.0
                )
        case ChangeRows():
            table = document.add_table(rows=len(part.rows), cols=4)
            for row_index, (where, what, who, when) in enumerate(part.rows):
                cells = table.rows[row_index].cells
                write_cell(cells[0], where, bold=True, mono=True)
                write_cell(cells[1], what)
                write_cell(cells[2], who)
                write_cell(cells[3], when, align=WD_ALIGN_PARAGRAPH.RIGHT)


def add_docx_sheet(document: Any, sheet: Sheet, checksum: str, first_page: bool) -> None:
    if not first_page:
        document.add_page_break()
    if sheet.header:
        styled_paragraph(document, sheet.header, size=7.5, color=FOOT_RGB, space_after=6.0)
    if sheet.letterhead:
        add_docx_letterhead(document, sheet.letterhead, sheet.watermark)
        add_docx_facts(document, sheet.facts)
    for section in sheet.sections:
        if section.title:
            styled_paragraph(
                document,
                section.title,
                size=9.5,
                bold=True,
                space_before=8.0,
                space_after=3.0,
            )
        for part in section.parts:
            add_docx_part(document, part)
    footer_parts = [sheet.footer]
    if sheet.numbering:
        footer_parts.append(sheet.numbering)
    if checksum:
        footer_parts.append(f"Checksum {checksum}")
    styled_paragraph(
        document,
        " · ".join(footer_parts),
        size=8.0,
        color=FOOT_RGB,
        space_before=10.0,
        space_after=0.0,
    )


def docx_of(paper: Paper, report_format: ReportFormat, signed_at: datetime | None = None) -> bytes:
    document = docx.Document()
    stamp = signed_at.astimezone(UTC) if signed_at else DRAFT_CREATED
    props = document.core_properties
    props.title = report_format.title
    props.author = "Parfocal"
    props.comments = f"Checksum {paper.checksum}" if paper.checksum else ""
    props.created = stamp
    props.modified = stamp

    doc_section = document.sections[0]
    width = Inches(8.5) if paper.letter else Mm(210)
    height = Inches(11.0) if paper.letter else Mm(297)
    if paper.landscape:
        doc_section.orientation = WD_ORIENT.LANDSCAPE
        doc_section.page_width = height
        doc_section.page_height = width
    else:
        doc_section.orientation = WD_ORIENT.PORTRAIT
        doc_section.page_width = width
        doc_section.page_height = height
    doc_section.left_margin = Mm(16)
    doc_section.right_margin = Mm(16)
    doc_section.top_margin = Mm(14)
    doc_section.bottom_margin = Mm(14)

    if paper.sheets:
        footer_par = doc_section.footer.paragraphs[0]
        footer_text = paper.sheets[0].footer
        if paper.checksum:
            footer_text = f"{footer_text} · Checksum {paper.checksum}"
        add_run(footer_par, footer_text, size=7.5, color=FOOT_RGB)

    for index, sheet in enumerate(paper.sheets):
        add_docx_sheet(document, sheet, paper.checksum, first_page=index == 0)

    buffer = io.BytesIO()
    document.save(buffer)
    return stamped_zip(buffer.getvalue(), stamp)


def stamped_zip(content: bytes, stamp: datetime) -> bytes:
    moment = stamp.timetuple()[:6]
    out = io.BytesIO()
    with (
        zipfile.ZipFile(io.BytesIO(content)) as source,
        zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as target,
    ):
        for entry in source.infolist():
            target.writestr(
                zipfile.ZipInfo(entry.filename, date_time=moment),
                source.read(entry.filename),
                compress_type=zipfile.ZIP_DEFLATED,
            )
    return out.getvalue()


HTML_STYLE = """
:root { color-scheme: light; }
* { box-sizing: border-box; }
body {
  margin: 0;
  padding: 24px 16px;
  background: #f3f2ee;
  color: #111111;
  font-family: "IBM Plex Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  display: grid;
  justify-items: center;
  gap: 24px;
}
.sheet {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 20px;
  background: #ffffff;
  padding: 36px 44px 24px;
  font-size: 10px;
  line-height: 1.4;
  box-shadow: 0 2px 12px rgba(0, 0, 0, 0.08);
  overflow: hidden;
}
.sheet.portrait { width: 620px; min-height: 877px; }
.sheet.landscape { width: 877px; min-height: 620px; }
.watermark {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  font-size: 64px;
  font-weight: 700;
  color: #e4e4e4;
  transform: rotate(-30deg);
  pointer-events: none;
  user-select: none;
}
.running-header { position: relative; font-size: 7.5px; color: #6b6b6b; }
.sheet-body { position: relative; display: grid; align-content: start; gap: 20px; flex: 1; }
.letterhead {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 24px;
  border-bottom: 1.5px solid #222222;
  padding-bottom: 14px;
}
.lab { display: flex; align-items: center; gap: 10px; }
.badge {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border-radius: 5px;
  background: #0f766e;
  color: #ffffff;
  font-size: 9px;
  font-weight: 700;
}
.lab-meta, .head-right { display: grid; }
.head-right { justify-items: end; text-align: right; }
.lab-name { font-size: 11px; font-weight: 700; }
.head-title { font-size: 15px; font-weight: 700; }
.head-sub { font-size: 8px; color: #555555; }
.facts {
  margin: 0;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px 16px;
  border-bottom: 1px solid #cccccc;
  padding-bottom: 14px;
}
.fact { display: grid; gap: 2px; }
.fact dt { font-size: 7.5px; color: #666666; }
.fact dd { margin: 0; font-weight: 600; }
.sections {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  align-content: start;
  gap: 24px;
}
.section { display: grid; align-content: start; gap: 8px; grid-column: span 2; }
.section.half { grid-column: span 1; }
.section h3 { margin: 0; font-size: 9px; font-weight: 700; }
.section-parts { display: grid; gap: 6px; }
.tiles { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 8px; }
.tile {
  display: grid;
  align-content: start;
  gap: 4px;
  border: 1px solid #cccccc;
  border-radius: 3px;
  padding: 6px 8px;
}
.tile-val {
  font-family: "IBM Plex Mono", ui-monospace, monospace;
  font-size: 17px;
  font-weight: 600;
}
.tile-ci {
  font-family: "IBM Plex Mono", ui-monospace, monospace;
  font-size: 7.5px;
  color: #555555;
}
.tile-lbl { font-size: 7.5px; color: #555555; }
table.ruled { width: 100%; border-collapse: collapse; font-size: 8.5px; }
table.ruled thead tr { border-bottom: 1px solid #222222; text-align: left; }
table.ruled th { padding: 0 4px 4px 0; font-weight: 700; }
table.ruled tbody tr { border-bottom: 1px solid #dddddd; }
table.ruled td { padding: 4px 4px 4px 0; }
.mono { font-family: "IBM Plex Mono", ui-monospace, monospace; }
.semibold { font-weight: 600; }
.right { text-align: right; }
.matrix-wrap { margin: 0; display: grid; gap: 8px; }
.matrix-grid {
  display: grid;
  width: fit-content;
  grid-template-columns: auto auto;
  align-items: center;
  column-gap: 6px;
}
.matrix-row-title {
  grid-row: 2;
  writing-mode: vertical-rl;
  transform: rotate(180deg);
  text-align: center;
  font-size: 7.5px;
  font-weight: 600;
  color: #444444;
}
.matrix-col-title {
  grid-column: 2;
  padding-left: 50px;
  text-align: center;
  font-size: 7.5px;
  font-weight: 600;
  color: #444444;
}
table.matrix {
  grid-column: 2;
  grid-row: 2;
  border-collapse: separate;
  border-spacing: 2px;
  font-size: 8.5px;
}
table.matrix th { width: 48px; font-weight: 400; color: #444444; }
table.matrix th.row-head { text-align: right; padding-right: 6px; }
table.matrix td { width: 48px; height: 20px; text-align: center; }
.bars { display: grid; gap: 6px; }
.lead { margin: 0; break-after: avoid; font-size: 13px; line-height: 1.35; font-weight: 600; }
.picture svg { display: block; width: 100%; }
.bars-head { font-size: 9px; font-weight: 600; }
.bar-row {
  display: grid;
  grid-template-columns: 96px minmax(0, 1fr) 22px;
  align-items: center;
  gap: 8px;
}
.bar-label { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.bar-track { height: 7px; background: #e6e6e6; }
.bar-fill { display: block; height: 100%; background: #1d5fd1; }
.lines { display: grid; gap: 4px; }
.lines p { margin: 0; }
.note { font-size: 7.5px; color: #666666; }
.empty { margin: 0; border-radius: 3px; background: #f6f4ef; padding: 8px; color: #555555; }
.figure { margin: 0; display: grid; gap: 4px; }
.figure-box { width: 100%; height: 120px; background: #eeeeee; }
.footer { position: relative; display: grid; gap: 2px; font-size: 8px; color: #6b6b6b; }
.footer-row { display: flex; justify-content: space-between; }
.checksum { font-size: 6.5px; color: #6b6b6b; }
@media print {
  body { background: #ffffff; padding: 0; gap: 0; }
  .sheet { box-shadow: none; break-after: page; }
}
""".strip()


def esc(value: str) -> str:
    return html.escape(value, quote=True)


def render_html_part(part: Part) -> str:
    match part:
        case Tiles():
            cards: list[str] = []
            for value, label, interval in part.tiles:
                ci_html = f'<span class="tile-ci">{esc(interval)}</span>' if interval else ""
                cards.append(
                    f'<div class="tile"><b class="tile-val">{esc(value)}</b>'
                    f'{ci_html}<small class="tile-lbl">{esc(label)}</small></div>'
                )
            return f'<div class="tiles">{"".join(cards)}</div>'
        case Table():
            head_cells = "".join(f'<th scope="col">{esc(cell)}</th>' for cell in part.head)
            body_rows: list[str] = []
            for row in part.rows:
                cells: list[str] = []
                for index, cell in enumerate(row):
                    cls = ' class="mono semibold"' if index == 0 and part.mono_first else ""
                    cells.append(f"<td{cls}>{esc(cell)}</td>")
                body_rows.append(f"<tr>{''.join(cells)}</tr>")
            return (
                f'<table class="ruled"><thead><tr>{head_cells}</tr></thead>'
                f"<tbody>{''.join(body_rows)}</tbody></table>"
            )
        case ObjectsTable():
            headers = ("ID", "Slide", "Object", *part.people)
            head_cells = "".join(f'<th scope="col">{esc(name)}</th>' for name in headers)
            body_rows = []
            for object_id, slide, what, answers in part.rows:
                ans_cells = "".join(
                    f'<td class="semibold" style="color:{ANSWER_HEX.get(ans, "#111111")}">'
                    f"{esc(ANSWER_WORDS.get(ans, ans))}</td>"
                    for ans in answers
                )
                body_rows.append(
                    f'<tr><td class="mono semibold">{esc(object_id)}</td>'
                    f"<td>{esc(slide)}</td><td>{esc(what)}</td>{ans_cells}</tr>"
                )
            return (
                f'<table class="ruled"><thead><tr>{head_cells}</tr></thead>'
                f"<tbody>{''.join(body_rows)}</tbody></table>"
            )
        case Matrix():
            peak = max([1, *(value for row in part.counts for value in row)])
            col_heads = "".join(f'<th scope="col">{esc(name)}</th>' for name in part.classes)
            body_rows = []
            for r_idx, (name, counts) in enumerate(zip(part.classes, part.counts, strict=True)):
                cells = [f'<th scope="row" class="row-head">{esc(name)}</th>']
                for c_idx, value in enumerate(counts):
                    diagonal = r_idx == c_idx
                    bg = (
                        f"rgba(29, 95, 209, {0.25 + 0.45 * value / peak:.2f})"
                        if diagonal
                        else "#eef3fb"
                    )
                    weight = ' class="semibold"' if diagonal else ""
                    cells.append(f'<td{weight} style="background:{bg}">{value}</td>')
                body_rows.append(f"<tr>{''.join(cells)}</tr>")
            return (
                '<figure class="matrix-wrap"><div class="matrix-grid">'
                '<span class="matrix-row-title">The AI said</span>'
                '<span class="matrix-col-title">Consensus of the reviewers</span>'
                f'<table class="matrix"><thead><tr><td></td>{col_heads}</tr></thead>'
                f"<tbody>{''.join(body_rows)}</tbody></table></div>"
                f'<figcaption class="note">{esc(part.caption)}</figcaption></figure>'
            )
        case Bars():
            peak = max([1, *(count for _, count in part.rows)])
            head = f'<b class="bars-head">{esc(part.heading)}</b>' if part.heading else ""
            rows_html = "".join(
                '<div class="bar-row">'
                f'<span class="bar-label">{esc(label)}</span>'
                '<span class="bar-track">'
                f'<span class="bar-fill" style="width:{100 * count / peak:.1f}%"></span>'
                "</span>"
                f'<span class="mono right">{count}</span></div>'
                for label, count in part.rows
            )
            return f'<div class="bars">{head}{rows_html}</div>'
        case Lead():
            under = f'<span class="note">{esc(part.under)}</span>' if part.under else ""
            return f'<p class="lead">{esc(part.text)}</p>{under}'
        case Picture():
            return f'<div class="picture">{part.svg}</div>'
        case Lines():
            gap = f' style="gap:{part.gap}px"' if part.gap else ""
            items = "".join(f"<p>{esc(line)}</p>" for line in part.lines)
            return f'<div class="lines"{gap}>{items}</div>'
        case Note():
            return f'<span class="note">{esc(part.text)}</span>'
        case Empty():
            return f'<p class="empty">{esc(part.text)}</p>'
        case Figure():
            cap = (
                f'<figcaption class="note">{esc(part.caption)}</figcaption>' if part.caption else ""
            )
            return f'<figure class="figure"><div class="figure-box"></div>{cap}</figure>'
        case ChangeRows():
            rows_html = "".join(
                f'<tr><td class="mono semibold">{esc(where)}</td><td>{esc(what)}</td>'
                f'<td>{esc(who)}</td><td class="right">{esc(when)}</td></tr>'
                for where, what, who, when in part.rows
            )
            return f'<table class="ruled"><tbody>{rows_html}</tbody></table>'


def render_html_section(section: Section) -> str:
    cls = "section half" if section.half else "section"
    title = f"<h3>{esc(section.title)}</h3>" if section.title else ""
    parts = "".join(render_html_part(part) for part in section.parts)
    return f'<section class="{cls}">{title}<div class="section-parts">{parts}</div></section>'


def render_html_sheet(sheet: Sheet, index: int, total: int, landscape: bool, checksum: str) -> str:
    orient = "landscape" if landscape else "portrait"
    pieces = [f'<article class="sheet {orient}" aria-label="Page {index} of {total}">']
    if sheet.watermark:
        pieces.append(f'<span aria-hidden="true" class="watermark">{esc(sheet.watermark)}</span>')
    if sheet.header:
        pieces.append(f'<div class="running-header">{esc(sheet.header)}</div>')
    pieces.append('<div class="sheet-body">')
    if sheet.letterhead:
        head = sheet.letterhead
        lines = "".join(f'<span class="head-sub">{esc(line)}</span>' for line in head.lines)
        pieces.append(
            '<header class="letterhead">'
            f'<div class="lab"><span class="badge">{esc(head.lab_short)}</span>'
            f'<span class="lab-meta"><b class="lab-name">{esc(head.lab_name)}</b>'
            f'<span class="head-sub">{esc(head.kind)}</span></span></div>'
            f'<div class="head-right"><b class="head-title">{esc(head.title)}</b>{lines}</div>'
            "</header>"
        )
        facts = "".join(
            f'<div class="fact"><dt>{esc(label)}</dt><dd>{esc(value)}</dd></div>'
            for label, value in sheet.facts
        )
        pieces.append(f'<dl class="facts">{facts}</dl>')
    sections = "".join(render_html_section(section) for section in sheet.sections)
    pieces.append(f'<div class="sections">{sections}</div></div>')
    num = f"<span>{esc(sheet.numbering)}</span>" if sheet.numbering else ""
    chk = f'<div class="checksum">Checksum {esc(checksum)}</div>' if checksum else ""
    pieces.append(
        f'<footer class="footer"><div class="footer-row"><span>{esc(sheet.footer)}</span>'
        f"{num}</div>{chk}</footer></article>"
    )
    return "".join(pieces)


def html_of(paper: Paper, report_format: ReportFormat) -> str:
    total = len(paper.sheets)
    sheets = "".join(
        render_html_sheet(sheet, index, total, paper.landscape, paper.checksum)
        for index, sheet in enumerate(paper.sheets, start=1)
    )
    checksum_meta = (
        f'<meta name="parfocal-evaluation-checksum" content="{esc(paper.checksum)}">'
        if paper.checksum
        else ""
    )
    return (
        "<!DOCTYPE html>"
        '<html lang="en"><head><meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width, initial-scale=1">'
        f"{checksum_meta}"
        f"<title>{esc(report_format.title)}</title>"
        f"<style>{HTML_STYLE}</style></head>"
        f"<body>{sheets}</body></html>"
    )
