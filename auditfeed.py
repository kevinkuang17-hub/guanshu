"""Public data provenance. Raw records never travel in routine account responses."""

import json, csv, hashlib, re, html, time
from concurrent.futures import ThreadPoolExecutor
import source, official


def digest(text):
    return hashlib.sha256(text.encode()).hexdigest()


def fetch(engine, key):
    stamp = source.now().isoformat(timespec="seconds")
    report = engine.batch[key] = dict(at=stamp, ok=False)
    start = time.monotonic()
    raw = source.fetch(key)
    url = getattr(raw, "url", source.ROOT + (source.FEEDS | source.MO_FEEDS)[key])
    report.update(
        ok=True,
        sha=digest(raw),
        url=url, mirror=url.startswith("https://cdn.jsdelivr.net/"),
        elapsed=round(1000*(time.monotonic()-start)),
    )
    engine.inputs[key] = raw
    return raw


def batch(engine, keys, optional=()):
    with ThreadPoolExecutor(max_workers=len(keys)) as workers:
        jobs = {k: workers.submit(fetch, engine, k) for k in keys}
        result = {}
        for k, job in jobs.items():
            try:
                result[k] = job.result()
            except (OSError, ValueError):
                if k not in optional:
                    raise
    return result


def records(key, raw):
    if key in ("history", "current"):
        for obj in json.loads(raw)["lotteryDraws"]:
            yield (
                obj["year"][2:] + "/" + str(obj["no"]).zfill(3),
                json.dumps(obj, ensure_ascii=False, separators=(",", ":")),
            )
    else:
        for line in raw.splitlines()[1:]:
            if not line:
                continue
            num = next(csv.reader([line]))[0]
            if re.fullmatch("[0-9]{7}", num):
                yield num[2:4] + "/" + num[4:], line


def commit(e, rows, n, t):
    d = e.d
    stamp = t.isoformat(timespec="seconds")
    store = d.setdefault("evidence", {})
    feeds = d.setdefault("feeds", {})
    events = d.setdefault("alerts", [])
    index = {r["id"]: r for r in rows}
    for key, info in e.batch.items():
        prev = feeds.get(key, {})
        if not info["ok"]:
            feeds[key] = dict(prev, ok=False, attempt=info["at"])
            if prev.get("ok", True):
                events.insert(0, dict(at=stamp, text=key + " 来源不可用"))
            continue
        data = dict(records(key, e.inputs[key]))
        good = [r for r in rows if key in r["sources"]]
        latest = good[-1]["id"] if good else None
        if prev.get("latest") != latest or not prev.get("ok"):
            events.insert(
                0, dict(at=stamp, text=key + " 同步至 " + (latest or "仅日程"))
            )
        feeds[key] = dict(
            info,
            count=len(good),
            latest=latest,
            behind=sum(r["id"] > latest for r in rows) if latest else None,
        )
        for issue, raw in data.items():
            if issue not in index and not (n and issue == n["id"]):
                continue
            bucket = store.setdefault(issue, {})
            old = bucket.get(key)
            if old and old["raw"] == raw:
                continue
            if old:
                events.insert(
                    0, dict(at=stamp, text=key + " " + issue + " 源记录变化，已留档")
                )
                d.setdefault("archiveRaw", {}).setdefault(issue, []).append(old)
            bucket[key] = dict(
                key=key, at=info["at"], sha=digest(raw), raw=raw, url=info["url"]
            )
    if n:
        clock = {
            k: n.get(k) for k in ("id", "open", "close", "day", "inferred", "drawAt")
        }
        if d.get("lastClock") != clock:
            events.insert(
                0,
                dict(
                    at=stamp,
                    text=n["id"]
                    + " "
                    + (
                        "研究期号更新"
                        if n.get("inferred")
                        else "日程更新，请复核开售与截止时间"
                    ),
                ),
            )
            d["lastClock"] = clock
    del events[60:]


def detail(d, issue):
    if not isinstance(issue, str) or not re.fullmatch("[0-9]{2}/[0-9]{3}", issue):
        raise ValueError("期号格式如 26/133")
    return dict(
        items=[
            dict(x, valid=digest(x["raw"]) == x["sha"])
            for x in d.get("evidence", {}).get(issue, {}).values()
        ],
        previous=len(d.get("archiveRaw", {}).get(issue, [])),
    )


GOV = "https://www.gov.mo/zh-hant/?s=%E5%85%AD%E5%90%88%E5%BD%A9"
DICJ = "https://www.dicj.gov.mo/zh-hant/news.html"


def notices(before):
    out = {}
    for key, url in [("gov", GOV), ("dicj", DICJ)]:
        prev = before.get(key, {})
        try:
            page = official.read(url).decode("utf8")
            if key == "gov":
                found = re.findall(
                    r'href="(https://www.gov.mo/zh-hant/news/[0-9]+/)">([^\n]+?)</a>',
                    page,
                )
                if not found:
                    raise ValueError()
                titles = [html.unescape(re.sub("<[^>]+>", "", x)) for _, x in found]
            else:
                titles = re.findall(r'\btitle:\s*"([^"\n]+)"', page)
                if not titles:
                    raise ValueError()
            hits = sorted(
                set(x[:150] for x in titles if re.search("六合彩|網上博彩|網絡博彩", x))
            )[:30]
            if key == "gov" and not hits:
                raise ValueError()
            out[key] = dict(
                ok=True,
                url=url,
                titles=hits,
                changed=prev.get("changed")
                if hits == prev.get("titles")
                else source.now().isoformat(timespec="seconds"),
            )
        except Exception:
            out[key] = dict(prev, url=url, ok=False)
    return out


MO_BULLETINS = [
    (
        "342656",
        "博彩监察协调局",
        "2020-09-04",
        "聲稱為“澳門六合彩”的網站，均屬虛假及非法",
    ),
    (
        "1098958",
        "司法警察局",
        "2024-10-18",
        "澳門特區政府從沒有批准任何公司經營“澳門六合彩＂",
    ),
]


def authority():
    checks = []
    for key, name, day, quote in MO_BULLETINS:
        url = "https://www.gov.mo/zh-hant/news/" + key + "/"
        state = "unavailable"
        try:
            raw = official.read(url).decode("utf8")
            body = "".join(re.findall(r"<p\b[^>]*>(.*?)</p>", raw, re.S | re.I))
            if body and "datePublished" in raw:
                state = (
                    "matched"
                    if quote in html.unescape(re.sub("<[^>]*>", "", body))
                    and re.search(r'"datePublished"\s*:\s*"' + day, raw)
                    else "review"
                )
        except Exception:
            pass
        checks.append(dict(name=name, day=day, url=url, state=state))
    return dict(
        at=source.now().isoformat(timespec="seconds"), checks=checks, officialOpen=None
    )


REFERENCE = source.ROOT + "ashin005/chinese-lottery-open-data/main/README.md"


def reference():
    from datetime import datetime

    result = dict(
        at=source.now().isoformat(timespec="seconds"), ok=False, slots={}, replay=None
    )
    try:
        text = official.read(REFERENCE).decode("utf8")
        if "新澳门六合彩" not in text:
            return result
        replay = set(
            re.findall(r"\[((?:[01][0-9]|2[0-3]):[0-5][0-9])\s+开奖实况回放\]", text)
        )
        if len(replay) == 1:
            result["replay"] = replay.pop()
        for line in text.splitlines():
            m = re.fullmatch(
                r"新澳门六合彩\s+第(20[0-9]{5})期\s+(开盘|开售|停售|封盘|截止)[：:]\s*(20[0-9]{2}-[0-9]{2}-[0-9]{2})[ T]([0-9]{2}:[0-9]{2}(?::[0-9]{2})?)\s*(?:UTC)?[+]08:00",
                line.strip(),
            )
            if not m:
                continue
            code, label, day, hour = m.groups()
            try:
                stamp = datetime.fromisoformat(day + "T" + hour + "+08:00")
            except ValueError:
                continue
            key = code[2:4] + "/" + code[4:]
            if not 1 <= int(code[-3:]) <= 366:
                continue
            slot = result["slots"].setdefault(key, {})
            field = "open" if label in ("开盘", "开售") else "close"
            value = stamp.isoformat()
            if slot.get(field, value) != value:
                slot["conflict"] = True
            slot[field] = value
            if slot.get("close") and slot.get("open") and slot["close"] <= slot["open"]:
                slot["conflict"] = True
        result["ok"] = True
    except Exception:
        pass
    return result
