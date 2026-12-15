"""核对 02G 菜单与用例覆盖，复算 04G 跨页样例。仅检查本地文档。"""
import json
import re
from pathlib import Path

DOCS = Path(__file__).resolve().parents[1]


def doc(prefix):
    path, = DOCS.glob(prefix + "-*.md")
    return path.read_text(encoding="utf-8")


def check(name, actual, expected):
    if actual != expected:
        raise ValueError(f"{name} 实际 {actual!r}，预期 {expected!r}")
    print("通过", name)


def rows(text, heading):
    block = text.split(heading, 1)[1].split("\n##", 1)[0]
    table = [line for line in block.splitlines() if line.startswith("| ")]
    return [[v.strip() for v in line.strip("|").split("|")] for line in table[2:]]


def coverage(prd, tests):
    menu = [r[1] for r in rows(doc("01"), "### 3.3 头像浮层")]
    check("头像菜单四组顺序", [r[1] for r in rows(prd, "### PC01")], menu)
    check("头像操作数", sum(len(group.split("、")) for group in menu), 10)
    actual = re.findall(r"^### AD(\d\d)　(\S+) /setting/(\S+)$", prd, re.M)
    source = [(r[0][-2:], r[1], r[2]) for r in rows(doc("01B"), "## 4. 管理中心 27 项导航")]
    check("后台入口数", len(actual), 27)
    check("后台编号、名称、路径及顺序", actual, source)
    expected = [f"PC{i:02d}" for i in range(1, 11)] + [f"AD{i:02d}" for i in range(30)]
    check("40 组需求", re.findall(r"^### ((?:PC|AD)\d\d)", prd, re.M), expected)
    pairs = re.findall(r"^\| (U\d\d) \| ((?:PC|AD)\d\d) \|", tests, re.M)
    check("80 项用例映射", pairs, [(f"U{i+1:02d}", expected[i//2]) for i in range(80)])


def personal(tests):
    unread, saved = {"N1", "N2", "N3"}, set()
    results = []
    for action in ("初始", "收藏", "N1", "N1", "N2", "全部"):
        if action == "收藏":
            saved.add("D02")
        elif action == "全部":
            unread.clear()
        else:
            unread.discard(action)
        results.append([str(len(unread)), str(len(saved)), "待处理", "未读"])
    check("J05 六步个人状态", [r[1:] for r in rows(tests, "## J05")], results)

    docs = [[v.strip() for v in line.strip("|").split("|")] for line in doc("02").splitlines()
            if re.match(r"^\| D0[1-4] \|", line)]
    check("首页基准条目", len(docs), 4)
    states = []
    for limited, invalid in [(False, False), (False, False), (True, True), (False, True)]:
        visible = [r for r in docs if not limited or r[2] == "办公支持"]
        counts = [sum(word in (r[1] + r[3]) for r in visible) for word in ("报销", "演示")]
        states.append((" / ".join(map(str, counts)), any(r[0] == "D02" for r in visible), not invalid))
    recorded = [(r[2], r[3] == "可读", r[4] == "可领取") for r in rows(tests, "## J06")]
    check("J06 搜索、旧链接与文件状态", recorded, states)


def billing(tests):
    data = json.loads((DOCS / "reference/02f-samples.json").read_text(encoding="utf-8"))
    calls = {r["id"]: r for r in data["calls"]}
    models = {r["id"]: r["name"] for r in data["models"]}
    events = rows(tests, "## 费用对账")
    check("计费事件不重复", len({r[0] for r in events}), len(events))
    check("本组可计费调用", sorted(r[1] for r in events), sorted(k for k,v in calls.items() if v["cents"]))
    for event, call, msg, day, model, tokens, cents in events:
        c = calls[call]
        check(event, (msg, model, int(tokens), int(cents), day >= c["day"]),
              (c["message"], models[c["model"]], c["tokens"], c["cents"], True))
    def totals(entries):
        return tuple(sum(int(r[i]) for r in entries) for i in (5, 6))
    check("当月 Token 和分", totals(events), (400, 15))
    check("昨日入账", totals([r for r in events if r[3] == "2026-12-15"]), (100, 3))
    check("跨日入账", totals([r for r in events if r[3] > calls[r[1]]["day"]]), (300, 12))


if __name__ == "__main__":
    cases = doc("04G")
    coverage(doc("02G"), cases)
    personal(cases)
    billing(cases)
