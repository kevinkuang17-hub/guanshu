"""Regional tickets. All amounts are integer minor units, never floats."""

from datetime import date, datetime, timedelta
from decimal import Decimal
import re
import secrets
import source, settlement
import entries as ticket_rules


def deadline(n):
    return (datetime.fromisoformat(n["saleStop"]) if n.get("saleStop")
            else datetime.fromisoformat(n["close"]) - timedelta(minutes=5))


def guard_ticket(user, body, state, t):
    old = user["tickets"].get(body.get("id", ""), {})
    n = state.get("upcoming") or {}
    for issue in (old.get("issue"), body.get("issue")):
        if not isinstance(issue, str):
            continue
        stop = state.get("stops", {}).get(issue)
        if issue == n.get("id"):
            if n.get("conflict"):
                raise ValueError("停售时间冲突，暂停票据修改")
            stop = n.get("saleStop") or stop
        if stop and (t >= datetime.fromisoformat(stop) or
                     any(r["id"] == issue for r in state["rows"])):
            raise ValueError("本期已锁定，不能新增、更改或删除票据，可登记实收")


def currency(value):
    if value not in ("CNY", "USD", "HKD"):
        raise ValueError("请选择人民币、美元或港币")
    return value


def ticket(user, body, rows, upcoming, market="HK"):
    old = user["tickets"].get(body.get("id", ""))
    if body.get("id"):
        if not old:
            raise ValueError("找不到该记录")
        if type(body.get("revision")) != int or body.get("revision") != old["revision"]:
            raise ValueError("记录已更新，请刷新后重试")
    if old and old.get("receipt"):
        raise ValueError("本票已有实际到账，请先撤销到账登记")
    if body.get("delete") is True:
        if not old:
            raise ValueError("找不到该记录")
        del user["tickets"][old["id"]]
        return "删除购票记录"
    kind, banks, lines = ticket_rules.validate(body, market)
    nums = body["nums"]
    issue = body.get("issue", "")
    if (
        not isinstance(issue, str)
        or not re.fullmatch(r"[0-9]{2}/[0-9]{3}", issue)
        or not 1 <= int(issue[3:]) <= (366 if market == "MO" else 200)
    ):
        raise ValueError("期号格式如 26/001")
    price = body.get("price")
    if (
        not isinstance(price, str)
        or not re.fullmatch(r"[0-9]{1,6}(?:\.[0-9]{1,2})?", price)
        or Decimal(price) <= 0
    ):
        raise ValueError("单价需为 0.01 至 999999.99，最多两位小数")
    cents = int(Decimal(price) * 100)
    copies = body.get("multiple")
    if type(copies) != int or not 1 <= copies <= 10000:
        raise ValueError("倍数需为 1 至 10000 的整数")
    if cents * copies * lines > 9007199254740991:
        raise ValueError("票据总额超出精确记账范围")
    if body.get("partial") and (
        kind == "single"
        or cents >= 1000
        or body.get("currency", user.get("currency", "HKD")) != "HKD"
    ):
        raise ValueError("仅对已确认票面的港币复式或胆拖部分单位按比例核算")
    stamp = source.now()
    try:
        day = date.fromisoformat(body.get("date", ""))
    except (ValueError, TypeError):
        raise ValueError("请填写购买日期")
    if day > stamp.date():
        raise ValueError("购买日期不能晚于今天")
    when = next((r["day"] for r in rows if r["id"] == issue), None)
    if upcoming and upcoming["id"] == issue:
        when = upcoming["day"]
    if when and day.isoformat() > when:
        raise ValueError("购买日期不能晚于开奖日")
    key = old["id"] if old else secrets.token_hex(12)
    ts = stamp.isoformat(timespec="seconds")
    user["tickets"][key] = dict(
        id=key,
        issue=issue,
        nums=sorted(nums),
        date=day.isoformat(),
        currency=currency(
            body.get(
                "currency",
                old.get("currency", "HKD") if old else user.get("currency", "HKD"),
            )
        ),
        cents=cents,
        multiple=copies,
        total=cents * copies * lines,
        kind=kind,
        bankers=banks,
        lines=lines,
        partial=body.get("partial", False),
        paper=body.get("paper", False),
        created=old["created"] if old else ts,
        updated=ts,
        revision=1 if not old else old["revision"] + 1,
    )
    entry = user["tickets"][key]
    if when:
        entry["targetDay"] = when
    if old:
        for field in ("previousPostings", "reversedReceipts", "posting"):
            if field in old:
                entry[field] = old[field]
        if old["issue"] != issue and entry.get("posting"):
            entry.setdefault("previousPostings", []).append(entry.pop("posting"))
    settlement.post(user, {r["id"]: r for r in rows}, market, ts)
    return "修改购票记录" if old else "新增购票记录"


def ledger(user, rows, upcoming):
    index = {r["id"]: r for r in rows}
    entries = []
    for item in user["tickets"].values():
        item = dict(item, currency=item.get("currency", "HKD"))
        draw = index.get(item["issue"])
        if draw:
            if (
                item.get("paper")
                and item.get("posting", {}).get("grade")
                and not item.get("receipt")
                and item["posting"]["state"] != "date"
            ):
                item["claimDay"] = ticket_rules.claim_day(draw["day"])
            hits = sorted(set(item["nums"]) & set(draw["balls"][:6]))
            special = draw["balls"][6] in item["nums"]
            entries.append(
                dict(
                    item,
                    status="done",
                    hits=hits,
                    special=special,
                    late=item["created"][:10] > draw["day"],
                )
            )
        else:
            entries.append(
                dict(
                    item,
                    status="pending"
                    if upcoming and upcoming["id"] == item["issue"]
                    else "unknown",
                )
            )
    return sorted(
        entries, key=lambda x: (x["date"], x["created"], x["id"]), reverse=True
    )


def predict(user, b, state):
    """Personal forecasts are not tickets. A revision cannot replace a closed prediction."""
    from datetime import datetime, timedelta

    t = source.now()
    n = state.get("upcoming")
    if (
        not n
        or n["id"] != b.get("issue")
        or state["paused"]
        or state["error"]
        or not state["last"]
        or abs((t - datetime.fromisoformat(state["last"])).total_seconds()) > 3600
    ):
        raise ValueError("请先同步有效的下一期日程")
    if n.get("conflict"):
        raise ValueError("停售时间冲突，暂停新增预判")
    if t >= deadline(n) or any(
        r["id"] == n["id"] for r in state["rows"]
    ):
        raise ValueError("本期已截止")
    numbers = b.get("numbers")
    if (
        not isinstance(numbers, list)
        or len(numbers) != 7
        or any(type(i) != int or not 1 <= i <= 49 for i in numbers)
        or len(set(numbers)) != 7
    ):
        raise ValueError("请填 6 个正码和 1 个特别号，七个号码不得重复")
    price = b.get("amount", "")
    if (
        not isinstance(price, str)
        or not re.fullmatch("[0-9]{1,6}(?:[.][0-9]{1,2})?", price)
        or Decimal(price) <= 0
    ):
        raise ValueError("请输入有效的试算金额")
    records = user.setdefault("predictions", {})
    hist = records.setdefault(n["id"], [])
    if hist and t >= deadline(hist[-1]):
        raise ValueError("原截止时间已过")
    if type(b.get("version", 0)) != int or b.get("version", 0) != len(hist):
        raise ValueError("版本冲突，请刷新页面")
    hist.append(
        dict(
            targetDay=n["day"],
            issue=n["id"],
            time=t.isoformat(timespec="seconds"),
            close=n["close"],
            saleStop=n.get("saleStop"),
            version=len(hist) + 1,
            numbers=numbers.copy(),
            currency=currency(b.get("currency", user.get("currency", "HKD"))),
            amount=int(Decimal(price) * 100),
        )
    )
    return "保存个人预判"


def personal(user, rows):
    draws = {r["id"]: r for r in rows}
    return [
        dict(
            p,
            currency=p.get("currency", "HKD"),
            actual=draws[p["issue"]]["balls"]
            if p["issue"] in draws
            and draws[p["issue"]]["day"] == p.get("targetDay", p["close"][:10])
            else None,
        )
        for hist in reversed(list(user.get("predictions", {}).values()))
        for p in reversed(hist)
    ]
