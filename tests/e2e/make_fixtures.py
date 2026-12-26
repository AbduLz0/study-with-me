"""Builds the lecture files used by the end-to-end test: a real .pptx and two PDFs."""
import sys
from pathlib import Path
from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_CONNECTOR, MSO_SHAPE
from pptx.oxml import parse_xml
from pptx.util import Inches, Pt
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas

out = Path(sys.argv[1]); out.mkdir(parents=True, exist_ok=True)
NAVY, GREY = RGBColor(0x1F, 0x3A, 0x5F), RGBColor(0x55, 0x5B, 0x66)
p = Presentation(); p.slide_width, p.slide_height = Inches(13.333), Inches(7.5)

def text(s, x, y, w, h, t, size=20, color=GREY, bold=False):
    f = s.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h)).text_frame; f.word_wrap = True
    for i, line in enumerate(t.split("\n")):
        r = (f.paragraphs[0] if i == 0 else f.add_paragraph()).add_run(); r.text = line; r.font.size = Pt(size); r.font.bold = bold; r.font.color.rgb = color

def box(s, x, y, w, h, t, fill, shape=MSO_SHAPE.ROUNDED_RECTANGLE):
    b = s.shapes.add_shape(shape, Inches(x), Inches(y), Inches(w), Inches(h)); b.fill.solid(); b.fill.fore_color.rgb = RGBColor.from_string(fill); b.line.color.rgb = NAVY
    b.text_frame.text = t; r = b.text_frame.paragraphs[0].runs[0]; r.font.size = Pt(18); r.font.color.rgb = NAVY; return b

def arrow(s, x0, y0, x1, y1):
    c = s.shapes.add_connector(MSO_CONNECTOR.STRAIGHT, Inches(x0), Inches(y0), Inches(x1), Inches(y1)); c.line.color.rgb = NAVY; c.line.width = Pt(2.5)

def slide(title):
    s = p.slides.add_slide(p.slide_layouts[6]); text(s, .7, .45, 12, 1, title, 34, NAVY, True); return s

s = slide("Public-Key Cryptography"); text(s, .75, 1.6, 9, 2, "CS 402, Lecture 3\nHow two strangers can share a secret", 24)
s = slide("The key distribution problem"); text(s, .75, 1.6, 11, 4, "• Symmetric ciphers need one shared key\n• How do you share it safely the first time?\n• With n people you need n(n - 1) / 2 keys\n• Public-key cryptography removes the shared secret", 24)
s = slide("RSA encryption")
box(s, .8, 3, 2.2, 1.1, "Message m", "FFFFFF"); box(s, 4.3, 3, 2.4, 1.1, "Encrypt", "DCE8FB"); box(s, 8, 3, 2.4, 1.1, "Decrypt", "DCE8FB"); box(s, 11.1, 3, 1.7, 1.1, "m", "FFFFFF")
box(s, 4.3, 1.55, 2.4, .8, "Public key (e, n)", "FFF1C9"); box(s, 8, 1.55, 2.4, .8, "Private key (d, n)", "FBDCDC")
for a in [(3, 3.55, 4.3, 3.55), (6.7, 3.55, 8, 3.55), (10.4, 3.55, 11.1, 3.55), (5.5, 2.35, 5.5, 3), (9.2, 2.35, 9.2, 3)]: arrow(s, *a)
text(s, .8, 4.8, 12, 2, "c = mᵉ mod n        m = cᵈ mod n\nThe public key can be shared with anyone. The private key never leaves its owner.", 22)
s.element.append(parse_xml('<p:timing xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:tnLst><p:par><p:cTn id="1" dur="indefinite" restart="never" nodeType="tmRoot"><p:childTnLst><p:animEffect transition="in" filter="fade"><p:cBhvr><p:cTn id="2" dur="500"/><p:tgtEl><p:spTgt spid="2"/></p:tgtEl></p:cBhvr></p:animEffect></p:childTnLst></p:cTn></p:par></p:tnLst></p:timing>'))
s = slide("Worked example"); text(s, .75, 1.6, 11, 4, "p = 3, q = 11, so n = 33 and φ(n) = 20\nChoose e = 3. Then d = 7, because 3 × 7 = 21 ≡ 1 (mod 20)\nEncrypt m = 4: c = 4³ mod 33 = 31\nDecrypt: 31⁷ mod 33 = 4", 24)
s = slide("Summary"); text(s, .75, 1.6, 11, 4, "• Two keys: one to share, one to keep\n• Security rests on factoring n being hard", 24)
p.save(out / "Ch03_Public-Key Cryptography.pptx")

c = canvas.Canvas(str(out / "Lecture 4 - Hash Functions.pdf"), pagesize=(960, 540))
for i in range(1, 9):
    c.setFont("Helvetica-Bold", 34); c.drawString(50, 460, f"Hash functions, part {i}"); c.setFont("Helvetica", 22); c.drawString(50, 390, "A hash maps any input to a fixed-size digest."); c.drawString(50, 350, f"Collision topic number {i}"); c.rect(60, 80, 260, 160); c.circle(560, 160, 90); c.showPage()
c.save()

c = canvas.Canvas(str(out / "big reader.pdf"), pagesize=A4)
for i in range(1, 401):
    c.setFont("Helvetica-Bold", 24); c.drawString(60, 770, f"Chapter page {i}"); c.setFont("Helvetica", 11)
    for k in range(45): c.drawString(60, 740 - k * 15, f"Line {k} of page {i}: " + "dense reference text " * 4)
    c.showPage()
c.save()
(out / "damaged.pdf").write_bytes(b"%PDF-1.7\nthis is not really a pdf")
(out / "damaged.pptx").write_bytes(b"PK\x03\x04 nonsense")
(out / "notes.txt").write_text("hello")
