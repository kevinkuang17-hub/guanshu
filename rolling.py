"""Reconstruct what the production selector would have chosen at each origin.
Only the last 604 draws are required. Never write these simulations to live scores.
"""

from functools import lru_cache
from itertools import accumulate
from math import comb
from datetime import date
import intelligence
import model

MAX_TRIALS = 300
STEP = 30
SIZES = (60, 180, 300)


def run(rows, config):
    width = intelligence.MINIMUM + MAX_TRIALS
    data = tuple(
        (r.get("market", "HK"), r["id"], tuple(r["balls"])) for r in rows[-width:]
    )
    return _replay(data, tuple(sorted(config["exclude"])))


def summarize(items):
    size = len(items)
    hits = sum(r["n"] for r in items)
    base = sum(r["base"] for r in items)
    return dict(
        size=size,
        hits=hits,
        base=base,
        extra=sum(r["special"] for r in items),
        expected=round(size * 36 / 49, 2),
        limits=model.REFERENCE[size],
        switches=sum(a["strategy"] != b["strategy"] for a, b in zip(items, items[1:])),
        won=sum(r["n"] > r["base"] for r in items),
        lost=sum(r["n"] < r["base"] for r in items),
        distribution=[sum(r["n"] == k for r in items) for k in range(7)],
    )


@lru_cache(maxsize=12)
def _replay(data, exclude):
    size = len(data) - intelligence.MINIMUM
    available = [n for n in SIZES if n <= size]
    if not available:
        return dict(
            ready=False, required=intelligence.MINIMUM + min(SIZES), count=len(data)
        )
    trials = trials_for(data, exclude)
    reports = {}
    for n in available:
        tail = trials[-n:]
        result = summarize(tail)
        result["segments"] = [summarize(tail[i : i + STEP]) for i in range(0, n, STEP)]
        reports[n] = result
    return dict(
        ready=True,
        trials=trials[-max(available) :],
        reports=reports,
        expectedP=[comb(6, k) * comb(43, 6 - k) / comb(49, 6) for k in range(7)],
        band=[model.REFERENCE[i] for i in range(1, max(available) + 1)],
    )


def validate(rows, n, t):
    if not rows:
        raise ValueError("来源没有完整开奖记录")
    last = None
    for x in rows:
        day = date.fromisoformat(x["day"])
        if day.isoformat() != x["day"] or day > t.date():
            raise ValueError("开奖日期无效")
        if last and (x["id"] <= last["id"] or x["day"] <= last["day"]):
            raise ValueError("期号重复或顺序异常")
        b = x["balls"]
        if (
            len(b) != 7
            or any(type(i) != int or not 1 <= i <= 49 for i in b)
            or len(set(b)) != 7
        ):
            raise ValueError("开奖号码无效")
        if not x.get("sources") or len(set(x["sources"])) != len(x["sources"]):
            raise ValueError("来源标记缺失或重复")
        last = x
    if n and (n["id"] <= last["id"] or n["day"] <= last["day"]):
        raise ValueError("待开奖日程与结果重复")


def dual(row):
    keys = set(row["sources"])
    return (
        {"macau", "xinao"} <= keys
        if row.get("market") == "MO"
        else "archive" in keys and bool(keys & {"history", "current"})
    )


def calibrated(records):
    """Real, date-matched locks only. Recompute from source scores after every correction."""
    items = sorted(
        (r for r in records.values() if r["status"] == "done" and r.get("scores")),
        key=lambda r: r["id"],
    )

    def stats(batch):
        count = len(batch)
        chosen = [r["scores"][r["config"]["mode"]] for r in batch]
        total = sum(x["n"] for x in chosen)
        specials = sum(x["special"] for x in chosen)
        return dict(
            count=count,
            hits=total,
            rate=round(total / (count * 6) * 100, 2) if count else None,
            extra=specials,
            extraRate=round(100 * specials / count, 2) if count else None,
            full=sum(x["n"] == 6 and x["special"] for x in chosen),
            mean=round(total / count, 3) if count else None,
            base=sum(x["scores"]["random"]["n"] for x in batch),
            latest=batch[-1]["id"] if batch else None,
            checked=max((x.get("scored", "") for x in batch), default=None),
        )

    reports = {}
    for n in (30, 60, 0):
        batch = items[-n:]
        s = stats(batch)
        s["prior"] = stats(items[-n * 2 : -n]) if n and len(items) >= 2 * n else None
        s["series"] = [
            dict(
                id=x["id"],
                n=x["scores"][x["config"]["mode"]]["n"],
                special=x["scores"][x["config"]["mode"]]["special"],
            )
            for x in batch[-60:]
        ]
        pair = [x for x in batch if x.get("advancedScore")]
        s["paired"] = dict(
            count=len(pair),
            auto=sum(x["advancedScore"]["n"] for x in pair),
            extra=sum(x["advancedScore"]["special"] for x in pair),
            full=sum(
                x["advancedScore"]["n"] == 6 and x["advancedScore"]["special"]
                for x in pair
            ),
            personal=sum(x["scores"][x["config"]["mode"]]["n"] for x in pair),
            base=sum(x["advancedControl"]["n"] for x in pair),
        )
        reports[n] = s
    return reports


def trials_for(data, exclude):
    size = len(data) - intelligence.MINIMUM
    rows = [dict(market=m, id=k, balls=list(b)) for m, k, b in data]
    # The first 124 rows warm up the longest candidate including the adaptive weights.
    offset = intelligence.SCREEN + intelligence.HOLDOUT
    sims = {
        w: model.run(
            rows,
            None,
            dict(model.DEFAULT, window=w, exclude=list(exclude)),
            limit=size + offset,
        )["back"]
        for w in intelligence.WINDOWS
    }
    sums = {
        (w, k): list(accumulate((x["scores"][k]["n"] for x in sim), initial=0))
        for w, sim in sims.items()
        for k in intelligence.MODES
    }
    joint = intelligence.joint_sums(sims)
    trials = []
    for i in range(size):
        # Never include the 60 held-out outcomes or target outcome in the selection score.
        board = intelligence.ranking(sums, i)
        top = board[0]
        w, k = top["window"], top["mode"]
        record = sims[w][i + offset]
        predicted = record["picks"][k]
        baseline = record["picks"]["random"]
        score = record["scores"][k]
        alt = intelligence.ranking(joint,i)[0]
        alternate = sims[alt["window"]][i+offset]["scores"][alt["mode"]]
        trials.append(
            dict(
                id=record["id"],
                numbers=predicted,
                control=baseline,
                window=w,
                mode=k,
                n=score["n"],
                freq60=sims[60][i+offset]["scores"]["freq"]["n"],
                decay60=sims[60][i+offset]["scores"]["decay"]["n"],
                joint=alternate["n"],jointSpecial=alternate["special"],
                special=score["special"],
                base=record["scores"]["random"]["n"],
                strategy=k + str(w),
                blocks=top["blocks"],
                margin=top["median"] - board[1]["median"],
            )
        )
    return trials
