"""Deterministic forecasts. All rolling features use strictly earlier rows."""

from hashlib import sha256
from math import exp
from collections import Counter

LABELS = {
    "auto": "自适应组合",
    "freq": "历史频次",
    "decay": "近期加权",
    "random": "随机对照",
}
DEFAULT = {"mode": "auto", "window": 60, "exclude": []}
VERSION = "1.1"


def preferences(c):
    if (
        not isinstance(c, dict)
        or set(c) != set(DEFAULT)
        or c["mode"] not in ("auto", "freq", "decay")
    ):
        raise ValueError("策略参数无效")
    if type(c["window"]) is not int or c["window"] not in (30, 60, 100):
        raise ValueError("历史窗口无效")
    xs = c["exclude"]
    if (
        not isinstance(xs, list)
        or len(xs) > 10
        or any(type(n) != int or not 1 <= n <= 49 for n in xs)
        or len(set(xs)) != len(xs)
    ):
        raise ValueError("最多排除 10 个不重复号码")
    return dict(c, exclude=sorted(xs))


def score(p, r):
    hit = sorted(set(p[:6]) & set(r["balls"][:6]))
    return {"hits": hit, "n": len(hit), "special": p[-1] == r["balls"][-1]}


def candidate(vals, allowed):
    nums = sorted(allowed, key=lambda n: (-vals[0][n], n))[:6]
    special = min((n for n in allowed if n not in nums), key=lambda n: (-vals[1][n], n))
    return sorted(nums) + [special]


def random_set(issue, allowed, market="HK"):
    key = f"{market}|{issue}|RND|1|"
    seq = sorted(allowed, key=lambda n: sha256(f"{key}{n:02}".encode()).digest())
    return sorted(seq[:6]) + [seq[6]]


def features(history):
    flat = [[0.0] * 50 for _ in range(2)]
    decay = [[0.0] * 50 for _ in range(2)]
    half = len(history) / 4
    for i, r in enumerate(reversed(history)):
        w = 2 ** (-i / half)
        for j, n in enumerate(r["balls"]):
            k = int(j == 6)
            flat[k][n] += 1
            decay[k][n] += w
    norm = len(history) / sum(decay[1])
    return flat, [[x * norm for x in v] for v in decay]


def run(rows, upcoming, config, limit=200, gap=0):
    c = preferences(config)
    w = c["window"]
    allowed = sorted(set(range(1, 50)) - set(c["exclude"]))
    if len(rows) < w:
        raise ValueError("历史不足，等待补齐")
    out = []
    recent = []
    # Include 24 warm-up forecasts before the evaluation period.
    for i in range(
        max(w + gap, len(rows) - limit - 24 - gap), len(rows) + int(bool(upcoming))
    ):
        target = rows[i] if i < len(rows) else upcoming
        end = i if i == len(rows) else i - gap
        hist = rows[end - w : end]
        flat, decay = features(hist)
        weight = 0.5
        # During a gap replay the intervening result was not known at forecast time.
        known = len(recent) - (gap if i < len(rows) else 0)
        if known > 0:
            # A regularised preference, bounded to [0.25, 0.75].
            weight = 0.25 + 0.5 / (1 + exp(-sum(recent[max(0,known-24):known]) / 6))
        mix = [
            [(1 - weight) * a + weight * b for a, b in zip(x, y)]
            for x, y in zip(flat, decay)
        ]
        picks = {
            k: candidate(v, allowed)
            for k, v in [("freq", flat), ("decay", decay), ("auto", mix)]
        }
        # Snapshot the actual pre-draw ranking, including excluded numbers.
        values = {"auto": mix, "freq": flat, "decay": decay}[c["mode"]]

        def order(kind, numbers):
            return sorted(numbers, key=lambda n: (-values[kind][n], n))

        rank = order(0, allowed)
        special_rank = order(1, set(allowed) - set(rank[:6]))
        picks["random"] = random_set(target["id"], allowed, target.get("market", "HK"))
        if i == len(rows):
            freq = Counter(n for r in hist for n in r["balls"][:6])
            sp = Counter(r["balls"][6] for r in hist)
            return {
                "back": out[-limit:],
                "next": dict(
                    target,
                    picks=picks,
                    rank=rank,
                    specialRank=special_rank,
                    weight=round(weight * 100, 2),
                    counts=[freq[n] for n in range(1, 50)],
                    special=[sp[n] for n in range(1, 50)],
                    first=hist[0]["id"],
                    last=hist[-1]["id"],
                    warm=min(len(recent), 24),
                ),
            }
        scores = {k: score(v, target) for k, v in picks.items()}
        recent.append(scores["decay"]["n"] - scores["freq"]["n"])
        out.append(
            dict(
                id=target["id"],
                picks=picks,
                scores=scores,
                weight=round(weight * 100, 2),
                rank=rank,
                specialRank=special_rank,
            )
        )
    return {"back": out[-limit:], "next": None}


def reference_ranges():
    """Central quantiles for cumulative hits under independent fair 6-of-49 draws."""
    from math import comb

    p = [comb(6, k) * comb(43, 6 - k) / comb(49, 6) for k in range(7)]
    pmf = [1.0]
    res = {}
    for size in range(1, 301):
        new = [0.0] * (len(pmf) + 6)
        for j, x in enumerate(pmf):
            for k, y in enumerate(p):
                new[j + k] += x * y
        pmf = new
        total = 0.0
        low = None
        for i, x in enumerate(pmf):
            total += x
            if low is None and total >= 0.025:
                low = i
            if total >= 0.975:
                res[size] = [low, i]
                break
    return res


REFERENCE = reference_ranges()
RANGES = {k: REFERENCE[k] for k in (30, 60, 100, 200)}
