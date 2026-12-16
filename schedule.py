"""Asia/Hong_Kong daily review, deadline checks and user-defined cost scenarios."""

from datetime import datetime, timedelta
from decimal import Decimal
import re
import source, ledger


def review_at(t):
    return t.astimezone(source.HK).replace(hour=8, minute=0, second=0, microsecond=0)


def due(state, t):
    at = review_at(t)
    return t >= at and state.get("reviewed") != at.date().isoformat()


def delay(t, seconds):
    at = review_at(t)
    if t >= at:
        at += timedelta(days=1)
    midnight = review_at(t).replace(hour=0) + timedelta(days=1)
    return min(seconds, (at - t).total_seconds(), (midnight - t).total_seconds())


def opening(n, stamp):
    if n.get("inferred"):
        return "无官方开盘时间"
    opened = n.get("open")
    if not opened:
        return "未提供开售时间"
    start = datetime.fromisoformat(opened[:10] if len(opened) == 10 else opened)
    first = datetime.fromisoformat(stamp).astimezone(source.HK)
    if start.tzinfo:
        return "早于开售" if first < start else "已过开售时刻"
    if first.date() < start.date():
        return "早于开售日"
    if first.date() == start.date():
        return "开售当日，时刻未核实"
    return "晚于开售日"


def budget(b):
    unit = b.get("price", "")
    if (
        not isinstance(unit, str)
        or not re.fullmatch(r"[0-9]{1,6}(?:\.[0-9]{1,2})?", unit)
        or Decimal(unit) <= 0
    ):
        raise ValueError("单价支持 0.01 至 999999.99")
    count = b.get("count")
    multiple = b.get("multiple")
    if not all(type(x) == int and 1 <= x <= 1000 for x in (count, multiple)):
        raise ValueError("注数和倍数限 1 到 1000 的整数")
    cents = int(Decimal(unit) * 100)
    return dict(
        currency=ledger.currency(b["currency"]),
        cents=cents,
        multiple=multiple,
        count=count,
        total=cents * multiple * count,
    )


def following(n):
    """Only a provisional study identifier, never a selling schedule."""
    if n.get("inferred"):
        return (datetime.fromisoformat(n["day"]) + timedelta(days=1)).strftime("%y/%j")
    year, index = n["id"].split("/")
    if int(index) >= 200 or n["day"][5:] >= "12-28":
        return None
    return year + "/" + str(int(index) + 1).zfill(3)


def prepare(pf, n, stamp, rows, snap):
    import model

    target = following(n)
    if not target or target in pf.get("ahead", {}):
        return
    # One unavailable draw separates input and target. Train the mixing rule with the same gap.
    plan = model.run(
        rows,
        dict(id=target, market=n.get("market", "HK")),
        pf["config"],
        limit=1,
        gap=1,
    )["next"]
    pf.setdefault("ahead", {})[target] = dict(
        id=target,
        after=n["id"],
        time=stamp,
        timing="待核日程",
        numbers=plan["picks"][pf["config"]["mode"]],
        control=plan["picks"]["random"],
        config=pf["config"],
        last=rows[-1]["id"],
        model=model.VERSION,
        sourceKeys=snap["sourceKeys"],
    )


def verify_early(pf, n, index):
    import model

    ahead = pf.get("ahead", {})
    if n and n["id"] in ahead:
        item = ahead[n["id"]]
        item["timing"] = opening(n, item["time"])
    for key, item in ahead.items():
        actual = index.get(key)
        if not actual or item.get("actual") == actual["balls"]:
            continue
        if item["after"] not in index or item["time"][:10] >= actual["day"]:
            item["timing"] = "无法核实提前量"
            continue
        item.update(
            actual=actual["balls"],
            score=model.score(item["numbers"], actual),
            baseline=model.score(item["control"], actual),
        )


def bind_mo(n, ref, previous, t):
    """Bind only this projected issue. A published deadline never moves later."""
    if not n:
        return
    old = previous or {}
    same = (old.get("id"), old.get("day")) == (n["id"], n["day"])
    slot = ref.get("slots", {}).get(n["id"], {})
    stop = slot.get("close") if ref.get("ok") else None
    if stop and (stop[:10] != n["day"] or not stop.endswith("+08:00")):
        stop = None
    shot = ("2026-12-16T21:15:00+08:00"
            if (n["id"], n["day"]) == ("26/350", "2026-12-16") else None)
    conflict = slot.get("conflict") or (shot and stop and shot != stop)
    if conflict:
        n["conflict"] = True
        stop = None
    stop = stop or shot
    if same and old.get("saleStop"):
        stop = min(stop or old["saleStop"], old["saleStop"])
    if stop:
        n.update(saleStop=stop, close=stop,
                 remindAt=(datetime.fromisoformat(stop)-timedelta(minutes=30)).isoformat())
    if same and old.get("conflict") and not ref.get("ok"):
        n["conflict"] = True
    if same and old.get("saleStop") and old.get("notified") and old["saleStop"] == stop:
        n["notified"] = True


def reminder(n, t):
    if not n or not n.get("saleStop") or n.get("conflict") or n.get("notified"):
        return False
    if datetime.fromisoformat(n["remindAt"]) <= t < datetime.fromisoformat(n["saleStop"]):
        n["notified"] = True
        return True
    return False


def refresh_mo(state, t):
    old = state.get("upcoming")
    if not old:
        return
    n = {k: v for k, v in old.items() if k not in ("conflict", "notified")}
    bind_mo(n, state.get("reference", {}), old, t)
    if n.get("saleStop"):
        state.setdefault("stops", {})[n["id"]] = n["saleStop"]
        if n["saleStop"] != old.get("saleStop"):
            state.pop("salePhase", None)
    state["upcoming"] = n
