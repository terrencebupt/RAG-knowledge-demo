"""Recreate offline PDF fixtures with reportlab, using a local CJK font."""
import os
from io import BytesIO
from pathlib import Path
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen.canvas import Canvas
from reportlab.lib.colors import HexColor

root = Path(__file__).resolve().parents[1] / "public" / "samples"
root.mkdir(exist_ok=True, parents=True)
pdfmetrics.registerFont(TTFont("Demo", os.environ.get("DEMO_FONT", "/Library/Fonts/Arial Unicode.ttf")))

topics = [
    ("出差样例甲", "差旅制度库 · 归档工作手册", "本手册仅供本地验证使用。"),
    ("行程确认", "确认出发地和目的地", "请将实际到达时间与申请记录逐项核对。"),
    ("出行日期", "按自然日记录行程", "跨日出行需要同时保留出发日期和到达日期。"),
    ("交通记录", "按出行顺序编号", "请检查交通记录与行程日期是否一致。"),
    ("住宿记录", "标明实际入住区间", "同一晚的住宿记录仅保留一项。"),
    ("费用分类", "区分交通和住宿", "按实际业务选择类别，补充金额和用途。"),
    ("金额核对", "逐笔核对明细", "汇总前检查币种与金额的小数位。"),
    ("变更说明", "行程变化时补充原因", "关联原申请，记录变更前后的差异。"),
    ("附件整理", "按日期整理材料", "请检查文件可读性并移除重复附件。"),
    ("提交复核", "确认申请信息无误", "请在提交前核对费用合计与收款信息。"),
    ("进度查询", "按申请编号查询", "如需修订，请保留原始编号。"),
    ("归档要求", "本次归档要交什么？", "本次归档需交行程单和费用凭证。"),
]


def make(version, padding):
    stream = BytesIO()
    c = Canvas(stream, pagesize=(540, 675), invariant=True, pageCompression=0)
    c.setTitle(f"出差样例甲 · {version}")
    for i, (topic, prompt, detail) in enumerate(topics, 1):
        def label(y, value, size, color="#142749", x=46):
            c.setFont("Demo", size)
            c.setFillColor(HexColor(color))
            c.drawString(x, y, value)
        label(620, "AIS    /    差旅制度库", 12, "#29489a")
        label(620, f"{version}     •     {i:02d} / 12", 11, "#60708e", 420)
        c.setStrokeColor(HexColor("#dce3f0"))
        c.line(46, 599, 494, 599)
        label(501, f"{i:02d}", 47, "#3661b9")
        label(445, topic, 32)
        label(380, prompt, 19)
        c.setFillColor(HexColor("#eef4ff"))
        c.roundRect(46, 278, 448, 71, 7, fill=1, stroke=0)
        if i == 12 and version == "v2":
            detail = "修订样例：请核对电子归档编号。"
        label(307, detail, 16, "#224c99", 65)
        c.line(46, 77, 494, 77)
        label(49, "本地演示材料    /    请勿用于实际业务", 10, "#71819b")
        if i == 1:
            c.addLiteral(" " * padding)
        c.showPage()
    c.save()
    return stream.getvalue()


for version in ["v1", "v2"]:
    # Valid whitespace in the first page stream gives the exact KB07 byte count.
    pad = 0
    for _ in range(5):
        data = make(version, pad)
        if version == "v2" or len(data) == 2 * 1024**2:
            break
        pad += 2 * 1024**2 - len(data)
    assert version == "v2" or len(data) == 2 * 1024**2
    (root / f"X-{version}.pdf").write_bytes(data)
