from docx import Document
from docx.oxml.ns import qn
import base64, io

def parse_docx(file_bytes: bytes) -> list:
    doc = Document(io.BytesIO(file_bytes))

    image_map = {}
    for rid, rel in doc.part.rels.items():
        if "image" in rel.reltype:
            try:
                blob = rel.target_part.blob
                ct = rel.target_part.content_type
                b64 = base64.b64encode(blob).decode()
                image_map[rid] = f"data:{ct};base64,{b64}"
            except:
                pass

    bloks = []
    current_html = ""
    para_count = 0
    MAX_PARA_PER_BLOK = 10

    def flush():
        nonlocal current_html
        if current_html.strip():
            bloks.append({"tipe": "teks", "konten": current_html})
            current_html = ""

    def is_heading(style_val):
        return any(x in style_val for x in ["heading", "head"]) or style_val in [
            "1",
            "2",
            "3",
            "4",
            "5",
        ]

    for element in doc.element.body:
        tag = element.tag.split("}")[-1]

        if tag == "p":
            blips = element.findall(".//" + qn("a:blip"))
            if blips:
                flush()
                para_count = 0
                for blip in blips:
                    embed = blip.get(qn("r:embed"))
                    if embed and embed in image_map:
                        bloks.append({"tipe": "gambar", "konten": image_map[embed]})
            else:
                style_el = element.find(qn("w:pPr") + "/" + qn("w:pStyle"))
                style_val = (
                    style_el.get(qn("w:val"), "").lower()
                    if style_el is not None
                    else ""
                )

                texts = []
                for run in element.findall(".//" + qn("w:r")):
                    rpr = run.find(qn("w:rPr"))
                    t_el = run.find(qn("w:t"))
                    if t_el is None or not t_el.text:
                        continue
                    t = t_el.text
                    if rpr is not None:
                        if rpr.find(qn("w:b")) is not None:
                            t = f"<strong>{t}</strong>"
                        if rpr.find(qn("w:i")) is not None:
                            t = f"<em>{t}</em>"
                        if rpr.find(qn("w:u")) is not None:
                            t = f"<u>{t}</u>"
                    texts.append(t)

                combined = "".join(texts).strip()
                if not combined:
                    continue

                if is_heading(style_val):
                    flush()
                    para_count = 0
                elif para_count >= MAX_PARA_PER_BLOK:
                    flush()
                    para_count = 0

                raw = "".join(texts)
                if "1" in style_val:
                    current_html += f"<h1>{raw}</h1>"
                elif "2" in style_val:
                    current_html += f"<h2>{raw}</h2>"
                elif "3" in style_val:
                    current_html += f"<h3>{raw}</h3>"
                else:
                    current_html += f"<p>{raw}</p>"

                para_count += 1

        elif tag == "tbl":
            flush()
            para_count = 0
            table_html = "<table><tbody>"
            rows = element.findall(".//" + qn("w:tr"))
            for r_idx, row in enumerate(rows):
                table_html += "<tr>"
                for cell in row.findall(".//" + qn("w:tc")):
                    cell_texts = [n.text or "" for n in cell.findall(".//" + qn("w:t"))]
                    tag_cell = "th" if r_idx == 0 else "td"
                    table_html += f"<{tag_cell}>{''.join(cell_texts)}</{tag_cell}>"
                table_html += "</tr>"
            table_html += "</tbody></table>"
            bloks.append({"tipe": "teks", "konten": table_html})

    flush()
    return bloks
