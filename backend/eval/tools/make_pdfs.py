"""Render the markdown fixtures to real PDFs (headings, paragraphs, tables, page breaks via \\f).
   Usage: python3 eval/tools/make_pdfs.py   (needs reportlab). The PDFs are committed, so this is optional."""
import re, sys, pathlib
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.lib import colors
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, PageBreak

ss = getSampleStyleSheet()
def render(md_path: pathlib.Path):
    story, rows = [], []
    def flush():
        nonlocal rows
        if rows:
            t = Table(rows, hAlign="LEFT"); t.setStyle(TableStyle([("GRID",(0,0),(-1,-1),0.5,colors.grey),("BACKGROUND",(0,0),(-1,0),colors.lightgrey),("FONTSIZE",(0,0),(-1,-1),10)]))
            story.extend([t, Spacer(1,12)]); rows = []
    for raw in md_path.read_text().splitlines():
        line = raw.rstrip()
        if line.startswith("|"):
            if re.match(r"^\|[-| :]+\|?$", line): continue
            rows.append([c.strip() for c in line.strip("|").split("|")]); continue
        flush()
        if line == "\\f": story.append(PageBreak())
        elif line.startswith("## "): story.extend([Paragraph(line[3:], ss["Heading2"])])
        elif line.startswith("# "): story.extend([Paragraph(line[2:], ss["Title"])])
        elif line.strip(): story.extend([Paragraph(line, ss["BodyText"]), Spacer(1,8)])
    flush()
    SimpleDocTemplate(str(md_path.with_suffix(".pdf")), pagesize=A4).build(story)

for p in pathlib.Path(__file__).parent.parent.joinpath("fixtures").rglob("*.md"):
    if p.name != "shared-notes.md": render(p)  # notes stay a .md on purpose (text path + injection)
