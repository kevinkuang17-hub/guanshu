"""One current posting per ticket. A published dividend is not a cash receipt."""

import re
from decimal import Decimal


from entries import histogram


def assess(ticket, draw, market):
    if not draw:
        return None
    main = draw["balls"][:6]
    hits = sorted(set(ticket["nums"]).intersection(main))
    special = draw["balls"][6] in ticket["nums"]
    counts = (
        histogram(ticket["nums"], ticket.get("bankers", []), draw["balls"])
        if market == "HK"
        else [0] * 8
    )
    wins = [k for k in range(1, 8) if counts[k]]
    level = (wins[0] if wins else 0) if market == "HK" else None
    units = {str(k): draw.get("dividends", {}).get(str(k)) for k in wins}
    unit = units.get(str(level))
    due = None
    if (
        ticket["date"] > draw["day"]
        or ticket.get("targetDay", draw["day"]) != draw["day"]
    ):
        state = "date"
    elif market == "MO":
        state = "rules"
    elif not wins:
        state = "lost"
        due = 0
    elif ticket.get("currency", "HKD") != "HKD":
        state = "currency"
    elif ticket["cents"] % 1000 and not ticket.get("partial"):
        state = "stake"
    elif any(type(v) != int or not 1 <= v <= 9999999999 for v in units.values()):
        state = "dividend"
    else:
        # HKD per $10 x cents staked per combination, divided by ten, gives cents.
        amounts = [
            counts[k] * units[str(k)] * ticket["cents"] * ticket["multiple"]
            for k in wins
        ]
        if any(v % 10 for v in amounts):
            state = "precision"
        elif sum(amounts) // 10 > 9007199254740991:
            state = "range"
        else:
            due = sum(amounts) // 10
            state = "awarded"
    combined = {}
    if ticket.get("kind", "single") != "single":
        combined = dict(
            counts=counts,
            units=units,
            kind=ticket["kind"],
            bankers=ticket["bankers"],
            nums=ticket["nums"],
            lines=ticket["lines"],
        )
    return dict(
        **combined,
        market=market,
        issue=ticket["issue"],
        day=draw["day"],
        balls=list(draw["balls"]),
        hits=hits,
        special=special,
        grade=level,
        state=state,
        unit=unit,
        currency=ticket.get("currency", "HKD"),
        cost=ticket["total"],
        due=due,
        net=None if due is None else due - ticket["total"],
    )


def post(book, index, market, stamp):
    changed = False
    for ticket in book.get("tickets", {}).values():
        current = assess(ticket, index.get(ticket["issue"]), market)
        old = ticket.get("posting")
        if current is None:
            continue
        if (
            old
            and old.get("kind") == current.get("kind")
            and all(old.get(k) == v for k, v in current.items())
        ):
            continue
        if old:
            ticket.setdefault("previousPostings", []).append(old)
        ticket["posting"] = dict(
            current, at=stamp, version=(old or {}).get("version", 0) + 1
        )
        changed = True
    return changed


def sync(accounts, index, market, stamp):
    changed = False
    for user in accounts.values():
        book = user if market == "HK" else user.get("macauBook", {})
        changed |= post(book, index, market, stamp)
    return changed


def receive(book, body, stamp):
    t = book.get("tickets", {}).get(body.get("id"))
    if not t or not t.get("posting"):
        raise ValueError("未匹配开奖，无法登记到账")
    p = t["posting"]
    if (
        type(body.get("revision")) is not int
        or body["revision"] != t["revision"]
        or type(body.get("version")) is not int
        or body["version"] != p["version"]
    ):
        raise ValueError("票据或派彩已更新，请刷新后重试")
    if body.get("undo") is True:
        if not t.get("receipt"):
            raise ValueError("没有可撤销的到账记录")
        t.setdefault("reversedReceipts", []).append(
            dict(t.pop("receipt"), reversedAt=stamp)
        )
        label = "撤销到账登记"
    else:
        if t.get("receipt") or p["state"] == "date":
            raise ValueError("请先复核票据或撤销原到账记录")
        value = body.get("amount")
        if not isinstance(value, str) or not re.fullmatch(
            "[0-9]{1,13}(?:[.][0-9]{1,2})?", value
        ):
            raise ValueError("请填写到账总金额，最多两位小数，不可含空格")
        amount = int(Decimal(value) * 100)
        t["receipt"] = dict(
            amount=amount,
            at=stamp,
            version=p["version"],
            net=amount - t["total"],
            currency=p["currency"],
        )
        label = "登记实际到账"
    t["revision"] += 1
    t["updated"] = stamp
    return label
