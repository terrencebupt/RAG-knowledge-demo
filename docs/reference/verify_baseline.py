"""离线检查 v0.10 基线的链接、需求映射与人日，不执行页面测试。"""

import re
from collections import Counter
from pathlib import Path
from urllib.parse import unquote, urlsplit

DOCS = Path(__file__).resolve().parents[1]
README = DOCS.parent / "README.md"


def check(condition, label):
    if not condition:
        raise ValueError(label)


def document(code):
    path, = DOCS.glob(f"{code}-*.md")
    return path.read_text(encoding="utf-8")


def rows(code, pattern):
    result = []
    for line in document(code).splitlines():
        if line.startswith("|"):
            cells = [value.strip() for value in line.strip("|").split("|")]
            if re.fullmatch(pattern, cells[0]):
                result.append(cells)
    return result


def series(prefix, count, start=1):
    return [f"{prefix}{i:02}" for i in range(start, start + count)]


def exact(values, expected, label):
    found = Counter(values)
    wanted = Counter(expected)
    check(found == wanted, f"{label} 缺失 {wanted - found}，多余或重复 {found - wanted}")


def check_files():
    paths = [README, *sorted(DOCS.glob("*.md"))]
    total = 0
    for path in paths:
        body = path.read_text(encoding="utf-8")
        width = None
        fenced = False
        for number, line in enumerate(body.splitlines(), 1):
            if line.startswith(("~~~", "```")):
                fenced = not fenced
            if fenced:
                continue
            if line.startswith("|"):
                size = len(re.split(r"(?<!\\)\|", line))
                if width is None:
                    width = size
                check(width == size and line.endswith("|"), f"{path.name} 第 {number} 行列数")
            else:
                width = None
            for target in re.findall(r"\]\(([^)]+)\)", line):
                url = urlsplit(target)
                if url.scheme or not url.path:
                    continue
                total += 1
                check((path.parent / unquote(url.path)).exists(),
                      f"{path.name} 第 {number} 行链接失效 {target}")
        check(not fenced, f"{path.name} 代码块未闭合")
    print(f"通过 {len(paths)} 份 Markdown 的表格结构与 {total} 个本地链接")


def check_cases():
    groups = set()
    cases = set()
    specs = [
        ("A", "T", 32, series("PF", 10)),
        ("B", "B", 32, series("WB", 10)),
        ("C", "K", 60, series("KB", 20)),
        ("D", "L", 48, series("FL", 16)),
        ("E", "E", 54, series("AG", 18)),
        ("F", "V", 60, series("GO", 20)),
        ("G", "U", 80, series("PC", 10) + series("AD", 30, 0)),
    ]
    for part, prefix, count, expected in specs:
        headings = re.findall(r"^#{2,3} (?:[一二三四五六七八九十]+、)?([A-Z]{2}\d+)",
                              document("02" + part), re.M)
        exact(headings, expected, "02" + part)
        tests = rows("04" + part, prefix + r"\d+")
        exact([row[0] for row in tests], series(prefix, count), "04" + part)
        linked = set()
        for case, target, *details in tests:
            refs = target.split(" / ")[0].split("、")
            check(set(refs) <= set(expected) and len(details) == 2 and all(details),
                  f"{case} 需求或步骤异常 {target}")
            linked.update(refs)
            cases.add(case)
        exact(linked, expected, f"02{part} 无对应场景")
        groups.update(linked)
    print(f"通过七册 {len(groups)} 组需求及 {len(cases)} 项用例的双向编号检查")

    home = rows("04", r"A\d+(?:\.\d+)? · .+")
    expected = [f"A{i:02}" + suffix for i, n in enumerate([1, 1, 1, 1, 2, 3, 3, 1, 1, 1], 1)
                for suffix in ([""] if n == 1 else [f".{j}" for j in range(1, n + 1)])]
    exact([r[0].split()[0] for r in home], expected, "首页步骤")
    exact(set(re.findall(r"F\d+", " ".join(r[0] for r in home))), series("F", 8) + ["F10"], "首页需求")
    for code in ["04", "02I"]:
        exact([r[0] for r in rows(code, r"J\d+")], series("J", 6), code)
    tests = rows("04H", r"X\d+")
    exact([r[0] for r in tests], series("X", 16), "联调补测")
    exact([r[0] for r in tests if r[1] == "条件" and "F09" in r[2]], ["X16"], "条件场景")
    decisions = rows("02H", r"R\d+")
    exact([r[0] for r in decisions], series("R", 16), "收口规则")
    exact([ref for r in decisions for ref in re.findall(r"X\d+", r[3])], series("X", 16), "补测映射")
    for code in ["02", "04"]:
        exact([r[0] for r in rows(code, r"W\d+")], series("W", 10), "工作包")
    source = rows("01", r"P\d+")
    exact([r[0] for r in source], series("P", 15), "页面清单")
    exact([(r[0], r[1]) for r in rows("02H", r"P\d+")], [(r[0], r[3]) for r in source], "页面归属")
    print("通过首页 15 项、15 个入口、10 个工作包、6 条链路及 16 项收口规则与补测映射")


def bounds(value):
    low, high = map(int, value.split("–"))
    check(0 < low <= high, f"人日区间 {value}")
    return low, high


def check_technical_plan():
    source = rows("01", r"P\d+")
    routes = [r for r in rows("03", r"P\d+") if len(r) == 4 and re.fullmatch(r"W\d+", r[1])]
    layers = {"P13": "SearchDialog", "P14": "AccountMenu"}
    exact([(r[0], r[1], r[2]) for r in routes],
          [(r[0], r[3], layers.get(r[0], r[2])) for r in source], "03 页面、工作包和载体")
    exact([r[0] for r in rows("03", r"J\d+")], series("J", 6), "03 演示链路")

    controls = []
    for row in rows("03", r"C\d+(?:–\d+)?"):
        ends = row[0][1:].split("–")
        controls.extend(f"C{n:02}" for n in range(int(ends[0]), int(ends[-1]) + 1))
    exact(controls, [r[0] for r in rows("01F", r"C\d+")], "03 组件分配")

    probes = rows("04I", r"M2V\d+")
    ids = series("M2V", 8)
    exact([r[0] for r in probes], ids, "04I 工程验证")
    for row in probes:
        check(len(row) == 5 and all(row) and row[-1] in {"待执行", "通过", "失败", "阻塞"},
              f"{row[0]} 工程记录不完整")
    links = rows("04I", r"X\d+")
    exact([(r[0], r[-1]) for r in links],
          [(r[0], r[1]) for r in rows("04H", r"X\d+")], "04I 补测阶段")
    for case, refs, method, phase in links:
        valid = refs == "无" if phase == "条件" else set(refs.split("、")) <= set(ids)
        check(valid and method, f"{case} 关联验证或方法不完整")
    print("通过 03 入口、组件、演示链路及 04I 的 8 项验证和 16 项补测引用")


def check_estimates():
    tasks = rows("00A", r"DEV\d+")
    exact([t[0] for t in tasks], series("DEV", 22), "任务")
    stages = [f"M{i}" for i in range(2, 9)]
    estimates = {key: [0, 0] for key in stages}
    done = set()
    for task, phase, priority, _, parents, _, days in tasks:
        check(priority in ("P0", "P1"), task)
        if task != "DEV01":
            check(set(parents.split("、")) <= done, f"{task} 未满足依赖 {parents}")
        done.add(task)
        for idx, value in enumerate(bounds(days)):
            estimates[phase][idx] += value
    summary = rows("00A", r"M\d+")
    check([r[0] for r in summary] == stages, "阶段排序")
    plan = rows("00", r"M\d+")
    exact([r[0] for r in plan], stages, "总计划阶段")
    totals = {r[0]: bounds(r[-1]) for r in plan}
    low = high = 0
    for phase, _, days, cumulative in summary:
        interval = tuple(estimates[phase])
        check(interval == bounds(days) == totals[phase], f"{phase} 阶段小计")
        low += interval[0]
        high += interval[1]
        check((low, high) == bounds(cumulative), f"{phase} 累计")
    for body in [document("00"), document("00A"), README.read_text(encoding="utf-8")]:
        check(f"{low}–{high} 人日" in body, "估算总数与入口文档不一致")
    print(f"通过 {len(tasks)} 项依赖和阶段小计，合计 {low}–{high} 人日，{low*6}–{high*6} 小时")


if __name__ == "__main__":
    check_files()
    check_cases()
    check_technical_plan()
    check_estimates()
