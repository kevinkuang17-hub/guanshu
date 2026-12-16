"""Independent first observation, never a substitute for a settled draw."""
import hashlib
import json
import re
import time
from datetime import datetime, timedelta
from urllib.error import HTTPError

import ultra
import ledger
import model
import rolling
import settlement
import source

URL = "https://api.macaumarksix.com/api/macaujc2.com"


def window(now):
    local = now.astimezone(source.HK)
    start = local.replace(hour=21, minute=32, second=0, microsecond=0)
    if local.hour < 6:
        start -= timedelta(days=1)
    return start


def parse(raw, now, start):
    packet = json.loads(raw)
    if not isinstance(packet, list) or len(packet) != 1:
        raise ValueError("当期接口格式异常")
    x = packet[0]
    if x["type"] != "8":
        raise ValueError("序列不符")
    stamp = datetime.strptime(x["openTime"], "%Y-%m-%d %H:%M:%S").replace(tzinfo=source.HK)
    if stamp < start:
        return None
    if (stamp >= start + timedelta(minutes=1) or stamp > now or
            x["expect"] != start.strftime("%Y%j") or
            not re.fullmatch(r"[0-9]{1,2}(,[0-9]{1,2}){6}", x["openCode"])):
        raise ValueError("期号、时间或号码异常")
    order = list(map(int, x["openCode"].split(",")))
    if len(set(order)) != 7 or min(order) < 1 or max(order) > 49:
        raise ValueError("号码异常")
    return dict(id=start.strftime("%y/%j"), day=start.date().isoformat(),
                balls=sorted(order[:6])+order[6:], order=order,
                opened=stamp.isoformat(), seen=now.isoformat(timespec="seconds"),
                sha=hashlib.sha256(raw.encode()).hexdigest())


HISTORY = "https://history.macaumarksix.com/history/macaujc2/y/"


def annual(raw, now, start):
    doc = json.loads(raw)
    if doc.get("result") is not True or doc.get("code") != 200 or not isinstance(doc.get("data"),list):
        raise ValueError("年度接口异常")
    target = start.strftime("%Y%j")
    matches = [r for r in doc["data"] if r["expect"]==target]
    if not matches:
        return None
    rec = parse(json.dumps(matches), now, start)
    if rec:
        rec.update(via="annual",sha=hashlib.sha256(raw.encode()).hexdigest())
    return rec


def poll(engine):
    now = source.now()
    start = window(now)
    age = (now-start).total_seconds()
    if age < 0:
        return min(300, -age)
    issue = start.strftime("%y/%j")
    with engine.mu:
        if issue in engine.d.get("flashes", {}):
            return 300
    delay = 15 if age < 600 else 60 if age < 3600 else 300
    try:
        raw = source.read_url(URL)
        result = parse(raw, source.now(), start)
        state = "已获取" if result else "等待当期发布"
    except HTTPError as exc:
        state = "接口返回 HTTP " + str(exc.code)
        if exc.code in (401,403,429):
            retry = (exc.headers or {}).get("Retry-After","")
            delay = max(3600,int(retry) if retry.isdigit() else 0)
    except (ValueError, KeyError, TypeError, IndexError):
        state = "格式或序列异常，已隔离"
    except OSError:
        state = "当期接口暂不可用"
    # Same publisher. Only fall back for a stale or unavailable endpoint, never a denial.
    if (age >= 90 and state in ("等待当期发布","当期接口暂不可用","接口返回 HTTP 502",
                                "接口返回 HTTP 503","接口返回 HTTP 504") and
            now.timestamp() >= getattr(engine,"next_annual",0)):
        engine.next_annual = now.timestamp()+300
        try:
            archive = source.read_url(HISTORY+str(start.year))
            result = annual(archive, source.now(), start)
            if result:
                state = "已获取"
        except HTTPError as exc:
            if exc.code in (401,403,429):
                retry = (exc.headers or {}).get("Retry-After","")
                engine.next_annual = now.timestamp()+max(3600,int(retry) if retry.isdigit() else 0)
        except (OSError,ValueError,KeyError,TypeError,IndexError,AttributeError):
            pass
    with engine.mu:
        d = engine.d
        previous = d.get("watch",{})
        if previous.get("id") == issue and previous["state"] == state:
            return delay
        d["watch"] = dict(id=issue, state=state, since=source.now().isoformat(timespec="seconds"))
        if state == "已获取":
            flashes = d.setdefault("flashes",{})
            flashes[issue] = result
            for old in sorted(flashes)[:-366]:
                del flashes[old]
            engine.log(source.now(), issue+" 当期快讯已采集，单独留档")
            delay = 300
        engine.save()
    return delay


def loop(engine):
    while True:
        try:
            time.sleep(poll(engine))
        except Exception as exc:
            print("当期快讯采集失败",type(exc).__name__,flush=True)
            time.sleep(60)


def actual(book, draw, nums):
    # A receipt is attached to an exact single-line selection. Never infer a purchase.
    totals = {}
    for t in book.get("tickets",{}).values():
        if (t["issue"] != draw["id"] or t.get("kind","single") != "single" or
                sorted(t["nums"]) != sorted(nums[:6])):
            continue
        p, r = t.get("posting") or {}, t.get("receipt") or {}
        k = t.get("currency","HKD")
        row = totals.setdefault(k,dict(cost=0,net=0,pending=0))
        row["cost"] += t["total"]
        if (not r or r["version"] != p.get("version") or p.get("balls") != draw["balls"]
                or p.get("day") != draw["day"] or p.get("state")=="date"):
            row["pending"] += 1
        else:
            row["net"] += r["amount"]-t["total"]
    return {k:dict(cost=str(v["cost"]), net=None if v["pending"] else str(v["net"]))
            for k,v in totals.items()}


def compare(data, book):
    draws = {r["id"]:r for r in data["rows"]}
    flashes = data.get("flashes",{})
    out = {}
    checks = [c for c in data.get("maxChecks",{}).values() if c["current"]]
    disputed = ultra.conflicts(data)
    agreed = {k for c in checks for k in c.get("sample",())}
    for issue in sorted(set(data["records"]) | set(book.get("predictions",{})) | set(flashes) | disputed,reverse=True):
        base, flash = draws.get(issue), flashes.get(issue)
        draw = base or flash
        if not draw:
            continue
        conflict = issue in disputed or bool(base and flash and (base["day"] != flash["day"] or base["balls"] != flash["balls"]))
        paired = bool(base and (rolling.dual(base) or flash or issue in agreed) and not conflict)
        row = dict(conflict=conflict, paired=paired, provisional=not base, flash=flash)
        if conflict or data.get("paused"):
            row["blocked"] = True
            out[issue] = row
            continue
        rec = data["records"].get(issue,{})
        hist = book.get("predictions",{}).get(issue,[])
        personal = hist[-1] if hist else {}
        sys = (rec.get("pro") or {}).get("numbers") if rec.get("status") in ("done","locked") else None
        for key, pick, nums in (("system",rec,sys),("person",personal,personal.get("numbers"))):
            if not nums or pick.get("targetDay",pick["close"][:10]) != draw["day"]:
                continue
            locked = datetime.fromisoformat(pick["time"])
            if (key=="person" and locked >= ledger.deadline(pick)) or (
                    flash and locked >= datetime.fromisoformat(flash["opened"])):
                continue
            side = dict(numbers=nums, time=pick["time"], **model.score(nums, draw))
            if base:
                side["actual"] = actual(book, base, nums)
            row[key] = side
        if "system" in row and "person" in row:
            row.update(amount=personal["amount"],currency=personal.get("currency","HKD"))
            if paired and draw.get("market","HK") == "HK" and row["currency"]=="HKD" and row["amount"]%1000==0:
                for key in ("system","person"):
                    slip = dict(issue=issue, nums=row[key]["numbers"][:6],date=draw["day"],
                                cents=row["amount"],total=row["amount"],multiple=1)
                    row[key]["net"] = settlement.assess(slip,draw,"HK")["net"]
        if flash or "system" in row or "person" in row:
            out[issue] = row
    return out
