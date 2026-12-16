"""HKJC Lotteries Rules 3.2–3.4, 3.9. Count combinations without expanding tickets."""

from math import comb
from datetime import date, timedelta


def validate(body, market):
    kind = body.get("kind", "single")
    nums = body.get("nums")
    banks = body.get("bankers", [])
    if kind not in ("single", "multiple", "banker") or (
        market != "HK" and kind != "single"
    ):
        raise ValueError("不支持该票种")
    for arr in (nums, banks):
        if (
            not isinstance(arr, list)
            or len(arr) > 49
            or any(type(i) is not int or not 1 <= i <= 49 for i in arr)
            or len(set(arr)) != len(arr)
        ):
            raise ValueError("号码必须是 01 至 49 之间互不重复的整数")
    if kind == "single" and len(nums) != 6:
        raise ValueError("单式必须选 6 个号码")
    if kind != "single" and len(nums) < 7:
        raise ValueError("复式或胆拖至少需要 7 个号码")
    if kind == "banker":
        if not 1 <= len(banks) <= 5 or not set(banks) <= set(nums):
            raise ValueError("请在所选号码内指定 1 至 5 个胆码")
    elif banks:
        raise ValueError("单式和复式不设胆码")
    for flag in ("partial", "paper"):
        val = body.get(flag, False)
        if type(val) != bool or (val and market != "HK"):
            raise ValueError("票面信息无效")
    return kind, sorted(banks), comb(len(nums) - len(banks), 6 - len(banks))


def grade(count, special):
    return 1 if count == 6 else 0 if count < 3 else (6 - count) * 2 + int(not special)


def histogram(nums, banks, balls):
    fixed = set(banks)
    rest = set(nums) - fixed
    main = set(balls[:6])
    good = len(rest & main)
    extra = int(balls[6] in rest)
    other = len(rest) - good - extra
    fixed_hits = len(main & fixed)
    counts = [0] * 8
    for h in range(good + 1):
        for s in range(extra + 1):
            n = 6 - len(fixed) - h - s
            if 0 <= n <= other:
                counts[grade(h + fixed_hits, s or balls[6] in fixed)] += comb(
                    good, h
                ) * comb(other, n)
    return counts


def claim_day(day):
    return (date.fromisoformat(day) + timedelta(days=60)).isoformat()
