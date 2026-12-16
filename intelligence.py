"""Time-ordered screening. Validation rows never determine the candidate order."""

import hashlib
import json
from functools import lru_cache
from statistics import median
from itertools import accumulate
from decimal import Decimal
import re
import model

VERSION = "2.0"
WINDOWS = (60, 30, 100)
MODES = ("auto", "freq", "decay")
SCREEN = 120
HOLDOUT = 60
MINIMUM = max(WINDOWS) + 24 + SCREEN + HOLDOUT


def analyse(rows, config):
    if len(rows) < MINIMUM:
        return {"ready": False, "required": MINIMUM, "count": len(rows)}
    series = tuple(
        (x.get("market", "HK"), x["id"], tuple(x["balls"])) for x in rows[-MINIMUM:]
    )
    return _analyse(series, tuple(sorted(config["exclude"])))


@lru_cache(maxsize=24)
def _analyse(series, exclude):
    rows = [dict(market=m, id=k, balls=list(b)) for m, k, b in series]
    runs = {
        w: model.run(
            rows,
            None,
            dict(model.DEFAULT, window=w, exclude=list(exclude)),
            limit=SCREEN + HOLDOUT,
        )["back"]
        for w in WINDOWS
    }
    totals = {
        (w, k): list(accumulate((x["scores"][k]["n"] for x in run), initial=0))
        for w, run in runs.items()
        for k in MODES
    }
    board = ranking(totals, 0)
    joint = ranking(joint_sums(runs), 0)[0]
    top = board[0]
    mode = top["mode"]
    validation = []
    # Replay with the chosen ranking (model.run only returns ranks for its active mode).
    replay = model.run(
        rows,
        None,
        dict(mode=mode, window=top["window"], exclude=list(exclude)),
        limit=HOLDOUT,
    )["back"]
    misses = [0, 0, 0]
    for x, row in zip(replay, rows[-HOLDOUT:]):
        positions = []
        for n in row["balls"][:6]:
            rank = x["rank"].index(n) + 1 if n in x["rank"] else 0
            positions.append(rank)
            if rank == 0:
                misses[0] += 1
            elif rank > 6:
                misses[1 if rank <= 12 else 2] += 1
        s = x["scores"][mode]
        ref = x["scores"]["random"]
        validation.append(
            dict(
                id=x["id"],
                positions=positions,
                numbers=x["picks"][mode],
                reference=x["picks"]["random"],
                hits=s["n"],
                extra=s["special"],
                base=ref["n"],
                baseExtra=ref["special"],
            )
        )
    h = sum(x["hits"] for x in validation)
    r = sum(x["base"] for x in validation)
    # Bind selection evidence to the exact source series and exclusion set.
    fingerprint = hashlib.sha256(
        json.dumps([VERSION, series, exclude], separators=(",", ":")).encode()
    ).hexdigest()
    return dict(
        ready=True,
        board=board, joint=joint,
        checks=validation,
        summary=dict(
            version=VERSION,
            window=top["window"],
            mode=mode,
            excluded=list(exclude),
            first=rows[-SCREEN - HOLDOUT]["id"],
            split=rows[-HOLDOUT - 1]["id"],
            start=validation[0]["id"],
            end=validation[-1]["id"],
            hits=h,
            random=r,
            extra=sum(x["extra"] for x in validation),
            misses=misses,
            randomExtra=sum(x["baseExtra"] for x in validation),
            range=model.RANGES[HOLDOUT],
            digest=fingerprint,
        ),
    )


def prediction(rows, upcoming, config):
    report = analyse(rows, config)
    if not report["ready"] or not upcoming:
        return None
    s = report["summary"]
    c = dict(mode=s["mode"], window=s["window"], exclude=s["excluded"])
    nxt = model.run(rows, upcoming, c, limit=1)["next"]
    joint = report["joint"]
    alt = nxt if c["window"]==joint["window"] else model.run(rows,upcoming,dict(c,window=joint["window"]),limit=1)["next"]
    fixed = (nxt if c["window"]==60 else alt if joint["window"]==60 else
             model.run(rows,upcoming,dict(c,window=60),limit=1)["next"])
    return dict(
        s,
        numbers=nxt["picks"][s["mode"]],
        observer=dict(version=OBSERVER_VERSION,numbers=fixed["picks"]["decay"]),
        challenger=dict(version=JOINT_VERSION, mode=joint["mode"], window=joint["window"],
                        numbers=alt["picks"][joint["mode"]]),
        control=nxt["picks"]["random"],
        rank=nxt["rank"],
        specialRank=nxt["specialRank"],
        target=upcoming["id"],
    )


def ceiling(value):
    if (
        not isinstance(value, str)
        or not re.fullmatch(r"[0-9]{1,9}(?:\.[0-9]{1,2})?", value)
        or Decimal(value) <= 0
    ):
        raise ValueError("每月限额应为正数，最多 9 位整数和 2 位小数")
    return int(Decimal(value) * 100)


def ranking(totals, start):
    # Stable tie order is shared by live predictions and historical replay.
    board = []
    for w in WINDOWS:
        for mode in MODES:
            sums = totals[w, mode]
            blocks = [
                sums[start + j + 40] - sums[start + j] for j in range(0, SCREEN, 40)
            ]
            board.append(
                dict(
                    window=w,
                    mode=mode,
                    blocks=blocks,
                    median=median(blocks),
                    total=sum(blocks),
                )
            )
    board.sort(key=lambda c: (-c["median"], -c["total"]))
    return board


JOINT_VERSION = "joint-120-v1"
OBSERVER_VERSION = "decay-60-v1"


def joint_sums(runs):
    """Reward the first main hit once more, keeping the same held-out selection window."""
    def value(score):
        n = score["n"]
        return n + int(n>0)
    return {(w,k):list(accumulate((value(x["scores"][k]) for x in run),initial=0))
            for w,run in runs.items() for k in MODES}
