"""Two public, third-party data feeds. Never evaluate executable remote content."""

import csv, json, io, re
from datetime import datetime, timezone, timedelta, date
from urllib.error import HTTPError
from urllib.request import Request, build_opener, HTTPRedirectHandler

HK = timezone(timedelta(hours=8))
ROOT = "https://raw.githubusercontent.com/"
MACAU = "marksixdata/marksix-draws-dataset/main/data/macau.csv"
MO_FEEDS = {
    "macau": MACAU,
    "xinao": "ashin005/chinese-lottery-open-data/main/data/xinao-history.csv",
}
FEEDS = {
    "archive": "marksixdata/marksix-draws-dataset/main/data/hkjc.csv",
    "history": "0xED01/hk-marksix-data/main/data/history.json",
    "current": "0xED01/hk-marksix-data/main/data/current.json",
}


def now():
    return datetime.now(HK)


class FixedOrigin(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        raise ValueError("数据源重定向已阻止")


class Download(str):
    def __new__(cls, data, url):
        result = super().__new__(cls, data)
        result.url = url
        return result


def fetch(key):
    path = (MO_FEEDS | FEEDS)[key]
    url = ROOT + path
    try:
        return Download(read_url(url), url)
    except OSError as exc:
        # Never use a cached schedule, or retry an access denial or rate limit.
        if key == "current" or (isinstance(exc, HTTPError) and exc.code not in (500,502,503,504)):
            raise
        mirror = "https://cdn.jsdelivr.net/gh/" + path.replace("/main/", "@main/")
        return Download(read_url(mirror), mirror)


def read_url(url):
    req = Request(
        url,
        headers={"User-Agent": "GuanShu-Private/4.3.0"},
    )
    with build_opener(FixedOrigin()).open(req, timeout=12) as resp:
        data = resp.read(2500001)
    if len(data) > 2500000:
        raise ValueError("数据超出大小限制")
    return data.decode("utf-8-sig")


def identity(key, day):
    if (
        not re.fullmatch(r"20[0-9]{5}", key)
        or not 1 <= int(key[4:]) <= 200
        or key[:4] != day[:4]
    ):
        raise ValueError("期号和日期不匹配")
    date.fromisoformat(day)
    return key[2:4] + "/" + key[4:]


def number(value):
    if not isinstance(value, str) or not re.fullmatch("[0-9]{1,2}", value):
        raise ValueError("号码必须为纯数字")
    return int(value)


def result(key, day, balls):
    idx = identity(key, day)
    if (
        len(balls) != 7
        or any(type(n) != int or not 1 <= n <= 49 for n in balls)
        or len(set(balls)) != 7
    ):
        raise ValueError("号码重复或超出范围 " + idx)
    return dict(id=idx, day=day, balls=sorted(balls[:6]) + balls[6:])


def adjacent(a, b):
    y, n = map(int, a["id"].split("/"))
    z, m = map(int, b["id"].split("/"))
    return a["day"] < b["day"] and (
        (y == z and n + 1 == m)
        or (y + 1 == z and m == 1 and a["day"][5:7] == "12" and b["day"][5:7] == "01")
    )


def parse(files, stamp):
    found = {}

    def put(r, src):
        if r["day"] > stamp.date().isoformat():
            raise ValueError("发现未来开奖结果")
        old = found.get(r["id"])
        if old and (old["balls"] != r["balls"] or old["day"] != r["day"]):
            raise ValueError("来源冲突 " + r["id"])
        if old:
            if src in old["sources"]:
                raise ValueError("同一来源期号重复")
            old["sources"].append(src)
        else:
            found[r["id"]] = dict(r, sources=[src])

    for r in csv.DictReader(io.StringIO(files["archive"])):
        if r["date"] < "2022-01-01":
            continue  # Earlier archive has duplicate dates.
        put(
            result(
                r["issue"],
                r["date"],
                [number(r[f"n{i}"]) for i in range(1, 7)] + [number(r["special"])],
            ),
            "archive",
        )
    archive_size = len(found)
    future = []
    for name in ["history", "current"]:
        raw = json.loads(files[name])
        if not raw["lotteryDraws"]:
            raise ValueError("来源没有记录")
        for item in raw["lotteryDraws"]:
            if not re.fullmatch("[0-9]{1,3}", str(item["no"])):
                raise ValueError("期号无效")
            key = item["year"] + f"{int(item['no']):03}"
            day = item["drawDate"][:10]
            idx = identity(key, day)
            b = item.get("drawResult") or {}
            if item["status"] == "Result":
                put(result(key, day, b["drawnNo"] + [b["xDrawnNo"]]), name)
                pool = item.get("lotteryPool") or {}
                if pool.get("status") == "Payout" and str(pool.get("unitBet")) == "10":
                    levels = [p.get("type") for p in (pool.get("lotteryPrizes") or [])]
                    if len(set(levels)) != len(levels) or any(
                        type(k) != int for k in levels
                    ):
                        raise ValueError("派彩奖级无效或重复 " + idx)
                    div = {
                        str(p["type"]): int(p["dividend"])
                        for p in (pool.get("lotteryPrizes") or [])
                        if p.get("type") in range(1, 8)
                        and re.fullmatch("[1-9][0-9]{0,9}", str(p.get("dividend", "")))
                    }
                    if div:
                        prior = found[idx].get("dividends", {})
                        if any(k in prior and prior[k] != v for k, v in div.items()):
                            raise ValueError("同一期派彩金额冲突 " + idx)
                        found[idx]["dividends"] = {**prior, **div}
            elif name == "current" and item["status"] in (
                "Defined",
                "Selling",
                "Open",
                "Closed",
                "Sell",
                "StopSell",
                "SellingStopped",
            ):
                if b.get("drawnNo"):
                    raise ValueError("待开奖数据包含号码")
                if not re.fullmatch(
                    r"[0-9-]{10}T[0-9]{2}:[0-9]{2}.*", item["closeDate"]
                ):
                    raise ValueError("截止时刻缺失")
                close = datetime.fromisoformat(item["closeDate"])
                draw_at = None
                if "T" in item["drawDate"]:
                    draw = datetime.fromisoformat(item["drawDate"])
                    if not draw.tzinfo or draw < close:
                        raise ValueError("开奖时刻异常")
                    draw_at = draw.astimezone(HK).isoformat()
                if (
                    close.tzinfo is None
                    or close.astimezone(HK).date().isoformat() != day
                ):
                    raise ValueError("日程时间异常")
                opened = item.get("openDate") or ""
                if opened:
                    if "T" in opened:
                        if not re.fullmatch(r"[0-9-]{10}T[0-9]{2}:[0-9]{2}.*", opened):
                            raise ValueError("开售时刻不完整")
                        dt = datetime.fromisoformat(opened)
                        if not dt.tzinfo or dt > close:
                            raise ValueError("开售时间异常")
                        opened = dt.astimezone(HK).isoformat()
                    else:
                        if not re.fullmatch(
                            r"[0-9]{4}-[0-9]{2}-[0-9]{2}(?:[+]08:00|Z)?", opened
                        ):
                            raise ValueError("开售日期异常")
                        opened = date.fromisoformat(opened[:10]).isoformat()
                        if opened > day:
                            raise ValueError("开售日期异常")
                if any(old["id"] == idx for old in future):
                    raise ValueError("待开奖期号重复 " + idx)
                future.append(
                    dict(
                        id=idx,
                        day=day,
                        open=opened,
                        drawAt=draw_at,
                        close=close.astimezone(HK).isoformat(),
                    )
                )
    rows = sorted(found.values(), key=lambda x: x["id"])
    if archive_size < 100 or not any(
        "archive" in r["sources"] and len(r["sources"]) > 1 for r in rows
    ):
        raise ValueError("缺少可交叉核对的历史")
    for a, b in zip(rows, rows[1:]):
        if not adjacent(a, b):
            raise ValueError("历史期号不连续 " + a["id"])
    nxt = min(future, key=lambda x: x["id"]) if future else None
    if nxt and (not adjacent(rows[-1], nxt) or nxt["id"] in found):
        raise ValueError("下一期与历史不连续")
    return rows, nxt


def retry_after(headers, minimum=3600):
    """Handle both forms of Retry-After. A malformed header must not stop the worker."""
    from email.utils import parsedate_to_datetime
    from math import ceil
    value = str((headers or {}).get("Retry-After", "")).strip()
    if re.fullmatch("[0-9]{1,9}", value):
        return max(minimum, int(value))
    try:
        target = parsedate_to_datetime(value)
        return max(minimum, ceil((target-now()).total_seconds()))
    except (TypeError, ValueError, OverflowError):
        return minimum
