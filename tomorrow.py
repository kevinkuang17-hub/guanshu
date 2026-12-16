"""Calendar-day forecasts, saved separately from regular draw locks and purchases."""
from datetime import date, datetime, timedelta
from functools import lru_cache

import intelligence
import ledger
import model
import source
import ultra


def target(n, now):
    today = now.astimezone(source.HK).date()
    day = today + timedelta(days=1)
    if not n or n.get("conflict"):
        return None
    if n.get("inferred"):
        if n["day"] not in (today.isoformat(),day.isoformat()):
            return None
        if n["id"] != date.fromisoformat(n["day"]).strftime("%y/%j"):
            return None
        return dict(id=day.strftime("%y/%j"),day=day.isoformat(),market="MO",
                    gap=int(n["day"]==today.isoformat()))
    if n["day"]==day.isoformat() and now < ledger.deadline(n):
        return dict(id=n["id"],day=n["day"],market="HK",gap=0)
    return None


@lru_cache(maxsize=24)
def choose_gap(series,exclude):
    # Rank only finished gap-one forecasts. No result for the intervening day is used.
    rows=[dict(id=k,market="MO",balls=list(b)) for k,b in series]
    sims={w:model.run(rows,None,dict(model.DEFAULT,window=w,exclude=list(exclude)),
                      limit=intelligence.SCREEN,gap=1)["back"] for w in intelligence.WINDOWS}
    return intelligence.ranking(intelligence.joint_sums(sims),0)[0]


def prepare(pf,state,now):
    n=state.get("upcoming")
    item=target(n,now)
    rows=state["rows"]
    if (not item or not rows or state.get("paused") or state.get("error") or not state.get("last")
            or not 0 <= (now-datetime.fromisoformat(state["last"])).total_seconds() <= 600):
        return
    gap=item["gap"]
    if rows[-1]["day"]>=item["day"]:
        return
    if item["market"]=="MO":
        last=date.fromisoformat(item["day"])-timedelta(days=1+gap)
        if rows[-1]["day"]!=last.isoformat() or rows[-1]["id"]!=last.strftime("%y/%j"):
            return
        if gap and n["id"] in state.get("flashes",{}):
            return
    versions=pf.get("tomorrow",{}).get(item["id"],[])
    if versions and (versions[-1]["gap"]<=gap or versions[-1]["day"]!=item["day"]):
        return
    config=versions[0]["config"] if versions else pf["config"]
    width=max(60,config["window"])+24+gap
    if len(rows)<width or {item["id"],rows[-1]["id"]} & ultra.conflicts(state):
        return
    nxt=model.run(rows,item,config,limit=1,gap=gap)["next"]
    saved=dict(item,time=now.astimezone(source.HK).isoformat(timespec="seconds"),
               last=rows[-1]["id"], through=rows[-1]["day"],model=model.VERSION,
               config=config,numbers=nxt["picks"][config["mode"]],
               control=nxt["picks"]["random"])
    required=max(intelligence.WINDOWS)+24+2+intelligence.SCREEN
    if not gap or len(rows)>=required:
        choice=choose_gap(tuple((r["id"],tuple(r["balls"])) for r in rows[-required:]),
                          tuple(config["exclude"])) if gap else dict(window=60,mode="decay")
        alt=nxt if config["window"]==choice["window"] else model.run(
            rows,item,dict(config,window=choice["window"]),limit=1,gap=gap)["next"]
        saved.update(observer=alt["picks"][choice["mode"]],observerMode=choice["mode"],
                     observerWindow=choice["window"])
    pf.setdefault("tomorrow",{}).setdefault(item["id"],[]).append(saved)


@lru_cache(maxsize=16)
def replay(series,mode,window,exclude,gap):
    rows=[dict(id=k,market=m,balls=list(b)) for k,m,b in series]
    config=dict(mode=mode,window=window,exclude=list(exclude))
    back=model.run(rows,None,config,limit=300,gap=gap)["back"]
    # Remove any origin without the same 24 fully observed calibration outcomes.
    allowed=max(0,len(rows)-window-24-2*gap)
    return [dict(id=r["id"],**r["scores"][mode]) for r in back[-allowed:]] if allowed else []


def view(pf,data,now):
    today=now.astimezone(source.HK).date()
    day=(today+timedelta(days=1)).isoformat()
    held=set(data["integrity"]["held"])
    rows=data["rows"]
    index={r["id"]:r for r in rows}
    intended=target(data["issue"],now)
    result=dict(day=day, target=intended, versions=[], history=[], scored=[], paused=bool(data.get("paused") or data.get("error")))
    scores=[[],[]]
    observer=[[],[]]
    for key, versions in sorted(pf.get("tomorrow",{}).items(),reverse=True):
        if not versions:
            continue
        if (intended and key==intended["id"] and versions[0]["day"]==day and key not in held
                and key not in index and versions[-1]["last"] not in held):
            result["versions"]=versions
        draw=index.get(key)
        if not draw:
            continue
        for v in versions:
            if (draw["day"]!=v["day"] or v["time"][:10]!=(date.fromisoformat(v["day"])-timedelta(days=1)).isoformat()
                    or key in held or v["last"] in held):
                continue
            score=model.score(v["numbers"],draw)
            scores[v["gap"]].append(dict(id=key,**score))
            if v.get("observer"):
                observer[v["gap"]].append(dict(id=key,**model.score(v["observer"],draw)))
            if len(result["history"])<12:
                result["history"].append(dict(v,score=score,actual=draw["balls"]))
    result["scored"]=[ultra.accuracy(group[::-1],set()) for group in scores]
    result["comparison"]=[ultra.accuracy(group[::-1],set()) for group in observer]
    if result["versions"]:
        v=result["versions"][-1]
        c=v["config"]
        subset=rows[-(300+c["window"]+24+2*v["gap"]):]
        if len(subset)>=c["window"]:
            series=tuple((r["id"],r.get("market","HK"),tuple(r["balls"])) for r in subset)
            trials=replay(series,c["mode"],c["window"],tuple(c["exclude"]),v["gap"])
            result["replay"]=ultra.accuracy(trials,held)
    return result
