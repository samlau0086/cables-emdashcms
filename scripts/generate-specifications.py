"""从产品配置生成英文 PDF；未提供的电气指标不作推断。"""
import json
from pathlib import Path
from reportlab.lib import colors
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle

root = Path(__file__).resolve().parent.parent
products = json.loads((root / "seed/catalog.json").read_text(encoding="utf-8"))
target = root / "public/specifications"
target.mkdir(parents=True, exist_ok=True)
styles = getSampleStyleSheet()
styles.add(ParagraphStyle(name="Label", fontName="Helvetica-Bold", fontSize=9, leading=13))
styles.add(ParagraphStyle(name="Value", fontName="Helvetica", fontSize=9, leading=13))
styles["Title"].fontName = "Helvetica-Bold"
styles["Title"].textColor = colors.HexColor("#191b1c")
styles["Title"].alignment = 0
for p in products:
    doc = SimpleDocTemplate(str(target / f"{p['slug']}.pdf"), pagesize=(595.28,841.89), rightMargin=48,leftMargin=48,topMargin=44,bottomMargin=48,title=f"{p['title']} - Configuration sheet",author="Foshan Zhichengxin Wire & Cable Co., Ltd.")
    story = [Paragraph("ZHICHENGXIN / WIRE &amp; CABLE", styles["Heading2"]), Spacer(1,30),
             Paragraph("CONFIGURATION SHEET",styles["Label"]),Spacer(1,12),
             Paragraph(p["title"],styles["Title"]),Paragraph(p["summary"],styles["BodyText"]),Spacer(1,24)]
    rows = [[Paragraph(row["name"],styles["Label"]),Paragraph(row["value"],styles["Value"])] for row in p["specifications"]]
    table = Table(rows,colWidths=[156,343],hAlign="LEFT")
    table.setStyle(TableStyle([("VALIGN",(0,0),(-1,-1),"TOP"),("TOPPADDING",(0,0),(-1,-1),13),("BOTTOMPADDING",(0,0),(-1,-1),13),("LINEABOVE",(0,0),(-1,0),2,colors.HexColor("#d92b21")),("LINEBELOW",(0,0),(-1,-1),.5,colors.HexColor("#dddddd"))]))
    story += [table,Spacer(1,24),Paragraph("Configuration options for quotation. This is not a final electrical datasheet. Electrical values, tolerances, compliance and delivery are confirmed against an approved specification and sample.",styles["BodyText"]),Spacer(1,24),Paragraph("Foshan Zhichengxin Wire &amp; Cable Co., Ltd.",styles["Heading3"]),Paragraph("Email: hanhuiwang0@gmail.com<br/>WhatsApp: +852 9329 0532<br/>Foshan, Guangdong, China",styles["BodyText"])]
    doc.build(story)
    print(f"已生成 {p['slug']}.pdf")
