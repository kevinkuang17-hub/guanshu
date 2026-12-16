"""Read-only cross checks. Supplemental feeds never mutate the draw or payment books."""
import csv
import hashlib
import io
import json
import re
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime

import model
import source

FEEDS = {
    "mt": ("HK", "mtmtmtm/mark-six-bet/main/data/mark-six.json"),
    "steve": ("HK", "stevetsang852/marksix-rd/main/data/processed/draws.json"),
    "onewan": ("MO", "onewan698/macau-marksix/main/data/draws.csv"),
}


def rows_of(key, text):
    if key == "onewan":
        reader = csv.reader(io.StringIO(text))
        if next(reader, [])[:9] != ["expect", "openTime", "n1", "n2", "n3", "n4", "n5", "n6", "special"]:
            raise ValueError("表头变化")
        for r in reader:
            if not r:
                continue
            if not re.fullmatch(r"20[0-9]{5}", r[0]):
                raise ValueError("期号异常")
            dt = datetime.strptime(r[1], "%Y-%m-%d %H:%M:%S")
            yield r[0][2:4]+"/"+r[0][4:], dt.date().isoformat(), [source.number(x) for x in r[2:9]], {}
    elif key == "mt":
        for r in json.loads(text)["draws"]:
            prizes = {}
            for item in r.get("prizes") or []:
                k, amount = item["tier"], item["unitPrizeHkd"]
                if type(k) is not int or not 1 <= k <= 7 or str(k) in prizes:
                    raise ValueError("奖级异常")
                if type(amount) is not int or not 0 <= amount < 10**10:
                    raise ValueError("奖金异常")
                prizes[str(k)] = amount
            yield r["drawNo"], r["drawDate"], r["numbers"]+[r["specialNumber"]], prizes
    else:
        for r in json.loads(text):
            if r["date"] >= "2022-01-01":
                yield r["issue"], r["date"], r["mains"]+[r["special"]], {}


def fingerprint(rows):
    parts = [(r["id"], r["day"], r["balls"], r.get("dividends")) for r in rows]
    return hashlib.sha256(json.dumps(parts, sort_keys=True).encode()).hexdigest()


def compare(key, text, rows, today, prior_conflicts=()):
    region = FEEDS[key][0]
    lookup = {x["id"]:x for x in rows}
    seen, matched, diffs = set(), set(), []
    paid = compared = 0
    for issue, day, balls, prizes in rows_of(key, text):
        parsed = date.fromisoformat(day)
        if (not re.fullmatch("[0-9]{2}/[0-9]{3}", issue) or issue in seen or
                not 1 <= int(issue[3:]) <= (366 if region=="MO" else 200) or
                day != parsed.isoformat() or parsed > today or day[:4] != "20"+issue[:2] or
                len(balls) != 7 or any(type(b) is not int or not 1 <= b <= 49 for b in balls)
                or len(set(balls)) != 7):
            raise ValueError("核对库格式异常")
        seen.add(issue)
        x = lookup.get(issue)
        if not x:
            continue
        compared += 1
        reason = []
        canonical = sorted(balls[:6])+balls[6:]
        if day != x["day"]:
            reason.append("日期")
        if canonical[:6] != x["balls"][:6]:
            reason.append("正码")
        if canonical[6] != x["balls"][6]:
            reason.append("特别号")
        if not reason:
            matched.add(issue)
            for tier, value in x.get("dividends", {}).items():
                if tier in prizes:
                    paid += 1
                    if value != prizes[tier]:
                        reason.append("第"+tier+"奖派彩")
        if reason:
            diffs.append(dict(id=issue, reason="、".join(reason), day=day, baseDay=x["day"],
                              numbers=canonical, base=x["balls"], prizes=prizes, basePrizes=x.get("dividends",{})))
    if not compared:
        raise ValueError("无重叠记录")
    # Missing rows cannot clear a previously verified discrepancy.
    unresolved = sorted((set(prior_conflicts) & set(lookup)) - seen)
    latest = max(seen)
    return dict(latest=latest, compared=compared, matches=len(matched), payouts=paid,
                conflicts=len(diffs)+len(unresolved), unresolved=unresolved, conflictIds=[x["id"] for x in diffs]+unresolved, examples=sorted(diffs,key=lambda d:d["id"],reverse=True)[:10],
                sample=[r["id"] for r in rows[-60:] if r["id"] in matched],
                lag=sum(i > latest for i in lookup),
                sha=hashlib.sha256(text.encode()).hexdigest())


def refresh(engine, key):
    with engine.mu:
        rows = engine.d["rows"]
        if not rows:
            return
        prior = engine.d.get("checks", {}).get(key, {})
        signature = fingerprint(rows)
    now = source.now()
    limit = 1800 if not prior.get("ok") or prior.get("lag") else 21600
    if prior.get("attempt") and prior.get("target") == signature and ("conflictIds" in prior or not prior.get("ok")):
        if 0 <= (now-datetime.fromisoformat(prior["attempt"])).total_seconds() < limit:
            return
    url = source.ROOT + FEEDS[key][1]
    stamp = now.isoformat(timespec="seconds")
    try:
        data = source.read_url(url)
        report = dict(compare(key, data, rows, now.date(), prior.get("conflictIds",())), ok=True, at=stamp, basis=signature)
    except Exception as exc:
        report = dict(prior, ok=False, error="下载失败" if isinstance(exc,OSError) else "资料未通过校验")
    report.update(attempt=stamp, target=signature, url=url)
    with engine.mu:
        if signature != fingerprint(engine.d["rows"]):
            return
        engine.d.setdefault("checks", {})[key] = report
        if (report.get("conflicts",0) != prior.get("conflicts",0) or
                report["ok"] != prior.get("ok",True)):
            alerts = engine.d.setdefault("alerts",[])
            alerts.insert(0,dict(at=stamp,text="ULTRA 交叉核对 · "+key+" 状态变化，请查看数据源"))
            del alerts[60:]
        engine.save()


def loop(hk, mo):
    with ThreadPoolExecutor(max_workers=3) as pool:
        while True:
            tasks = [pool.submit(refresh,hk if market=="HK" else mo,key)
                     for key,(market,_) in FEEDS.items()]
            for task in tasks:
                try:
                    task.result()
                except Exception as exc:
                    print("ULTRA 交叉核对未完成",type(exc).__name__,flush=True)
            time.sleep(60)


def summary(data):
    rows = data["rows"]
    if not rows:
        return {}
    market = rows[-1].get("market","HK")
    signature = fingerprint(rows)
    checks = {}
    for k,(region,path) in FEEDS.items():
        if region != market:
            continue
        r = data.get("checks",{}).get(k,{})
        checks[k] = dict(r, url=source.ROOT+path,
                         current=bool(r.get("ok") and r.get("basis")==signature and
                                      0 <= (source.now()-datetime.fromisoformat(r["at"])).total_seconds() < 25200))
    return checks


def live(records):
    # Compare paired forecasts on the same prospectively locked draws, capped at 60.
    done = sorted((r for r in records.values() if r.get("status")=="done" and
                   r.get("advancedControl") and r.get("scores",{}).get(r.get("config",{}).get("mode")) and
                   r.get("advancedScore")),key=lambda r:r["id"])[-60:]
    if not done:
        return None
    n = len(done)
    scores = [r["advancedScore"] for r in done]
    return dict(size=n, first=done[0]["id"], last=done[-1]["id"], limits=model.REFERENCE[n],
                hits=sum(s["n"] for s in scores), special=sum(s["special"] for s in scores),
                selected=sum(r["scores"][r["config"]["mode"]]["n"] for r in done),
                control=sum(r["advancedControl"]["n"] for r in done),
                distribution=[sum(s["n"]==k for s in scores) for k in range(7)])
