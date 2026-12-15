"""离线复算 04F 的虚构样例。只读当前目录下的 JSON，不连接网站。"""
from collections import Counter
from datetime import date, datetime, timedelta
from decimal import Decimal, ROUND_HALF_UP
from pathlib import Path
import json


def check(label, result, expected):
    if result != expected:
        raise ValueError(f"{label}  实际 {result!r}  预期 {expected!r}")
    print(label, result)


def percent(n, d):
    if d == 0:
        return None
    return (Decimal(n) * 100 / d).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


def health(libraries, weights):
    """示例均有完整四维分或无分。分层和阈值用未舍入的分数。"""
    scores = {}
    for key, lib in libraries.items():
        dims = lib["scores"]
        if len(dims) != len(weights):
            raise ValueError(key)
        if None not in dims:
            scores[key] = sum(Decimal(str(s)) * w for s, w in zip(dims, weights)) / 100
    count = len(scores)
    mean = (sum(scores.values()) / count).quantize(Decimal("0.1"), rounding=ROUND_HALF_UP) if count else None
    return (percent(count, len(libraries)), mean, percent(sum(s >= 80 for s in scores.values()), count))


def consumption(calls):
    ms = [x["ms"] for x in calls if x["ms"] is not None]
    return (len(calls), sum(x["tokens"] for x in calls), sum(not x["ok"] for x in calls),
            sum(ms) / len(ms) if ms else None, sum(x["cents"] for x in calls))


def analysis(responses, votes, since, until):
    formal = {x["id"] for x in responses if x["type"] == "正式" and since <= x["day"] <= until}
    ratings = [v for v in votes if v["answer"] in formal]
    q, f = len(formal), len(ratings)
    p = sum(v["vote"] == "赞" for v in ratings)
    n = f - p
    u = sum(v["vote"] == "踩" and v["state"] in ("待处理", "处理中") for v in ratings)
    return q, f, percent(p, f), percent(p, q), percent(n, q), percent(f, q), percent(u, n)


def main():
    data = json.loads(Path(__file__).with_name("02f-samples.json").read_text(encoding="utf-8"))
    tables = {}
    for key in ("libraries", "documents", "issues", "views", "calls", "feedback", "responses", "models"):
        tables[key] = {r["id"]: r for r in data[key]}
        if len(tables[key]) != len(data[key]):
            raise ValueError(f"{key} 标识重复")
    start, end = data["period"]
    today = datetime.fromisoformat(data["asOf"]).date()
    check("统计截止日", end, today.isoformat())
    libs, docs = tables["libraries"], tables["documents"]
    weights = data["weightsPct"]
    check("权重之和", sum(weights), 100)
    check("P06 覆盖率、均分、健康比例", health(libs, weights), (75, Decimal("53.3"), Decimal("33.33")))
    issues = tables["issues"]
    def backlog():
        return sum(i["status"] not in ("已关闭", "已忽略") for i in issues.values())
    check("P06 待处理", backlog(), 2)
    replies = [r for r in data["responses"] if start <= r["day"] <= end]
    citations = set()
    for r in replies:
        if r["type"] != "正式":
            continue
        for src in r["sources"]:
            doc, version = src.split("#")[0].split("@")
            if int(version) != docs[doc]["version"]:
                raise ValueError(src)
            citations.add((r["id"], doc))
    cited = {doc for _, doc in citations}
    views = [v for v in data["views"] if start <= v["day"] <= end]
    active = cited | {v["document"] for v in views}
    check("P07 库、文档、活跃、引用率", (len(libs), len(docs), len(active), percent(len(cited), len(docs))), (4, 4, 2, 50))
    check("正式回答与文档的不同组合", len(citations), 2)
    check("员工查看", Counter(v["user"] for v in views), {"甲": 3, "乙": 1})
    check("逐日人数", [len({v["user"] for v in views if v["day"] == d}) for d in (start, end)], [1, 2])
    calls = [r for r in data["calls"] if start <= r["day"] <= end]
    check("P08 调用、Token、失败、毫秒、分", consumption(calls), (4, 400, 1, 300, 15))
    check("模型组、消息、明细", (len({r["model"] for r in calls}), len({r["message"] for r in calls}), len(calls)), (3, 2, 4))
    votes = data["feedback"]
    check("每个被评价回答仅一条有效反馈", len({x["answer"] for x in votes}), len(votes))
    check("P09 两日", analysis(replies, votes, start, end), (4, 3, Decimal("33.33"), 25, 50, 75, 50))
    check("P09 今日", analysis(replies, votes, end, end), (3, 2, 50, Decimal("33.33"), Decimal("33.33"), Decimal("66.67"), 100))
    feedback_today = [x for x in votes if x["day"] == end]
    check("P10 今日总量、待处理、分类命中", (len(feedback_today), sum(x["state"] == "待处理" for x in feedback_today), sum(len(set(x["labels"])) for x in feedback_today)), (3, 1, 3))
    users = {x["user"] for x in replies if (today - date.fromisoformat(x["day"])).days < 60}
    check("P11 全部、今日、用户、主题", (len(replies), sum(x["day"] == end for x in replies), len(users), len({x["topic"] for x in replies if x["topic"]})), (5, 4, 3, 2))
    check("60 天日期起点", (today - timedelta(days=59)).isoformat(), "2026-10-17")

    change = data["j04"]
    contributions = set()
    issue = issues[change["issue"]]
    baseline = Path(__file__).resolve().parents[1] / "04F-知识治理与运营分析验收.md"
    section = baseline.read_text(encoding="utf-8").split("## J04 联调逐步核对表")[1]
    steps = [line.split("|")[1:-1] for line in section.split("## 执行记录")[0].splitlines()
             if line.startswith("| ")][2:]
    check("J04 核对步骤数", len(steps), 6)

    def compare_step(index):
        _, avg, ratio = health(libs, weights)
        n, tokens, _, elapsed, cost = consumption(list(tables["calls"].values()))
        pending = sum(i["library"] == "A" and i["status"] not in ("已关闭", "已忽略")
                      for i in issues.values())
        a_score = sum(s * w for s, w in zip(libs["A"]["scores"], weights)) / 100
        result = [f"{pending} / {backlog()}", str(len(contributions)), f"{a_score:g} / {avg}",
                  f"{ratio}%", str(len(docs)), f"{n} / {tokens}", f"{elapsed:g} / {cost / 100:.2f}"]
        check(steps[index][0].strip(), result, [c.strip() for c in steps[index][1:]])

    def save_revision():
        docs[change["updatedDocument"]]["version"] = change["newVersion"]
        tables["calls"].setdefault(change["call"]["id"], change["call"])

    def close_issue():
        issue["status"] = "已关闭"
        if issue["assignee"] == "甲":
            contributions.add(issue["id"])

    compare_step(0)
    save_revision()
    compare_step(1)
    issue["status"] = "待验收"
    compare_step(2)
    close_issue()
    compare_step(3)
    libs[issue["library"]]["scores"] = change["newScores"]
    compare_step(4)
    save_revision()
    close_issue()
    compare_step(5)
    check("J04 待办、文档、X 版本", (backlog(), len(docs), docs["X"]["version"]), (1, 4, 2))
    check("J04 覆盖率、均分、健康比例", health(libs, weights), (75, Decimal("56.7"), Decimal("66.67")))
    check("J04 复检后调用", consumption(list(tables["calls"].values())), (5, 450, 1, 280, 16))


if __name__ == "__main__":
    main()
