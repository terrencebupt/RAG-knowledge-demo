"""按仓库内已跟踪的项目文档生成 Obsidian 查阅副本，保留本地编辑。"""

import argparse
import hashlib
import json
import os
import re
import subprocess
from pathlib import Path
from urllib.parse import unquote, urlsplit


ROOT = Path(__file__).resolve().parents[1]
HOME = Path("知识库demo.md")
GROUPS = {
    "00": "00-项目管理",
    "01": "01-页面调研",
    "02": "02-产品需求",
    "03": "03-技术方案",
    "04": "04-测试验收",
    "05": "05-演示说明",
}
LOCAL = re.compile(r"\]\(([^)\n]+)\)")
MANIFEST = ".ais-docs-sync.json"


def sources():
    listing = subprocess.check_output(
        ["git", "ls-files", "-z", "--", "README.md", "docs", "public/samples"], cwd=ROOT
    )
    result = {}
    for name in listing.decode().strip("\0").split("\0"):
        src = Path(name)
        if name == "README.md":
            dest = Path(GROUPS["00"], "README.md")
        elif src.parent == Path("docs") and src.suffix == ".md":
            dest = Path(GROUPS.get(src.name[:2], "其他文档"), src.name)
        elif src.is_relative_to("docs/reference") and src.suffix in {".png", ".svg", ".json", ".txt"}:
            dest = Path("90-附件", src.relative_to("docs/reference"))
        elif src.parent == Path("public/samples") and src.suffix == ".pdf":
            dest = Path("90-附件", "PDF样本", src.name)
        else:
            continue
        if (ROOT / src).is_symlink() or not (ROOT / src).resolve().is_relative_to(ROOT):
            raise ValueError(f"来源不是仓库内的普通文件 {src}")
        result[src] = dest
    return result


def home(paths):
    notes = {p.stem.split("-")[0]: p for p in paths if p.suffix == ".md"}

    def link(code, label):
        return f"[{label}]({notes[code].as_posix()})"

    stage = re.search(r"^## 当前阶段[^\n]*", (ROOT / "README.md").read_text(), re.M)
    lines = [
        "# 知识库 demo · 项目首页",
        "",
        "TorchV 全站知识管理平台的本地演示项目。这里汇集页面证据、产品规则、实现方案和测试结果。",
        "",
        stage[0] if stage else "## 项目进度",
        "",
        " · ".join(link(k, v) for k, v in [
            ("README", "启动与使用"), ("00A", "开发任务与排期"),
            ("02H", "范围与待核项"), ("03", "技术方案"), ("04D", "M5 知识加工验收"), ("04C", "M4 知识库验收"), ("04", "M3 首页与搜索验收"), ("04A", "公共框架验收"), ("04I", "M2 验证结果"),
        ]),
        "",
        " · ".join(link(k, v) for k, v in [
            ("05", "演示手册"), ("04Z", "知识加工对照与补足"), ("04Y", "知识库对照与补足"), ("04X", "DEV22 交付验收"),
            ("04W", "四视口对照"), ("04V", "全站逐项台账"),
        ] if k in notes),
        "",
        "## 按功能查阅",
        "",
        "| 模块 | 页面依据 | 需求 | 验收 |",
        "| --- | --- | --- | --- |",
    ]
    for title, research, spec, tests in [
        ("首页与全局搜索", "01", "02", "04"),
        ("公共框架", "01G", "02A", "04A"),
        ("工作台", "01H", "02B", "04B"),
        ("知识库管理", "01I", "02C", "04C"),
        ("知识加工", "01J", "02D", "04D"),
        ("智能体", "01K", "02E", "04E"),
        ("知识治理与运营分析", "01L", "02F", "04F"),
        ("个人中心与管理中心", "01M", "02G", "04G"),
    ]:
        lines.append(f"| {title} | {link(research, research)} | {link(spec, spec)} | {link(tests, tests)} |")
    lines.extend([
        "",
        f"跨模块联调可从{link('02I', '数据与状态约定')}进入，对照{link('04H', '跨模块补测')}。",
        "",
        "## 全部文档",
    ])
    for group in sorted({p.parent for p in notes.values()}):
        lines.extend(["", f"### {group.name[3:] if group.name[:2].isdigit() else group.name}", ""])
        for p in sorted(p for p in notes.values() if p.parent == group):
            label = "项目说明与运行指南" if p.stem == "README" else p.stem.replace("-", "　", 1)
            lines.append(f"- [{label}]({p.as_posix()})")
    lines.extend(["", "## 阅读样本", ""])
    for p in sorted(p for p in paths if p.suffix == ".pdf"):
        lines.append(f"- [出差样例甲 · {p.stem}]({p.as_posix()})")
    lines.extend([
        "",
        "## 文档维护",
        "",
        f"原文由[本地 Git 仓库]({ROOT.as_uri()})管理。脚本和源码链接仅在原电脑上可用。",
        "建议把讨论和评审记录写在单独的笔记里，用双向链接关联对应分册。",
        "在仓库根目录运行 `python3 scripts/sync_obsidian.py` 更新副本。检测到手动编辑时会保留原文并列出冲突。同步不会删除笔记。",
    ])
    return "\n".join(lines) + "\n"


def render():
    mapping = sources()
    output = {HOME: home(mapping.values()).encode()}
    for src, dest in mapping.items():
        if src.suffix != ".md":
            output[dest] = (ROOT / src).read_bytes()
            continue

        def rewrite(match):
            url = urlsplit(match[1])
            if url.scheme or url.netloc or not url.path:
                return match[0]
            target = (ROOT / src.parent / unquote(url.path)).resolve()
            if not target.is_file() or not target.is_relative_to(ROOT):
                raise ValueError(f"{src} 的引用不存在或超出仓库 {match[1]}")
            to = mapping.get(target.relative_to(ROOT))
            path = os.path.relpath(to, dest.parent) if to else target.as_uri()
            return "](" + path.replace(" ", "%20") + match[1][len(url.path):] + ")"

        body = LOCAL.sub(rewrite, (ROOT / src).read_text(encoding="utf-8"))
        back = os.path.relpath(HOME, dest.parent)
        nav = f"[项目首页]({back}) · [仓库原文]({(ROOT / src).as_uri()})"
        heading, _, content = body.partition("\n")
        output[dest] = f"{heading}\n\n{nav}\n{content}".encode()
    return output


def digest(data):
    return hashlib.sha256(data).hexdigest()


def sync(folder, check):
    folder = folder.resolve(strict=True)
    state = folder / MANIFEST
    if state.is_symlink():
        raise ValueError("同步记录不能为符号链接")
    previous = json.loads(state.read_text()) if state.exists() else {}
    desired = render()
    updates, conflicts = [], []
    for relative, data in desired.items():
        path = folder / relative
        if path.resolve() != path:
            raise ValueError(f"跳过符号链接路径 {path}")
        if path.exists():
            existing = path.read_bytes()
            if existing == data:
                continue
            if previous.get(str(relative)) != digest(existing):
                conflicts.append(str(relative))
                continue
        updates.append(relative)
    if conflicts:
        raise SystemExit("发现本地修改，未写入任何文档。请先合并以下文件\n" + "\n".join(conflicts))
    if check and updates:
        raise SystemExit("以下文件尚未同步\n" + "\n".join(map(str, updates)))
    if not check:
        for relative in updates:
            path = folder / relative
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(desired[relative])
        current = {str(p): digest(data) for p, data in desired.items()}
        if current != previous:
            state.write_text(json.dumps(current, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    notes = sum(p.suffix == ".md" for p in desired)
    print(f"{folder} · {notes} 篇笔记（含首页），{len(desired)-notes} 个附件，本次更新 {len(updates)} 个文件")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--target", type=Path, default=Path.home() / "Documents/Obsidian/知识库demo")
    parser.add_argument("--check", action="store_true", help="只检查内容差异，不写入")
    args = parser.parse_args()
    sync(args.target, args.check)
