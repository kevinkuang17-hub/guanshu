"""Public draw replay only. Compute outside the account lock and discard obsolete runs."""
from collections import Counter
from functools import lru_cache
import secrets
import time

import intelligence
import model
import rolling
import source
import ultra


def inputs(state):
    return tuple((r.get("market","HK"),r["id"],tuple(r["balls"])) for r in state["rows"])


@lru_cache(maxsize=24)
def replay_block(block):
    # Each block carries its own warmup. Cache compact scores, never account settings.
    return tuple((x["id"],x["n"],x["joint"],x["special"],x["jointSpecial"],
                  x["freq60"],x["decay60"],x["base"])
                 for x in rolling.trials_for(block, ()))


def totals(rows):
    if not rows:
        return {"size":0}
    out = dict(size=len(rows),first=rows[0][0],last=rows[-1][0])
    for key,col in (("current",1),("joint",2),("freq",5),("decay",6),("random",7)):
        out[key] = dict(one=sum(x[col]>0 for x in rows),total=sum(x[col] for x in rows),
                        three=sum(x[col]>=3 for x in rows))
    out["current"]["special"] = sum(x[3] for x in rows)
    out["joint"]["special"] = sum(x[4] for x in rows)
    return out


def assess(series, held):
    warm = intelligence.MINIMUM
    trials = []
    for i in range(0,len(series)-warm,300):
        trials.extend(replay_block(series[i:i+warm+300]))
    usable = [x for x in trials if x[0] not in held]
    clean = []
    last_bad = -warm-1
    for i,(_,issue,_) in enumerate(series):
        if issue in held:
            last_bad = i
        if i >= warm and i-last_bad > warm:
            clean.append(trials[i-warm])
    blocks = [totals(usable[i:i+300]) for i in range(0,len(usable),300)]
    validation=None
    if len(clean)>=180:
        cut=len(clean)*2//3
        train, test=totals(clean[:cut]),totals(clean[cut:])
        winner=max(("current","joint","freq","decay"),key=lambda name:train[name]["one"])
        validation=dict(key=winner,train=train,test=test)
    return dict(validation=validation,full=totals(usable),clean=totals(clean),blocks=blocks, warm=warm,
                excluded=len(trials)-len(usable), touched=len(usable)-len(clean),
                version=intelligence.VERSION, jointVersion=intelligence.JOINT_VERSION,
                at=source.now().isoformat(timespec="seconds"))


def key(engine):
    return inputs(engine.d),frozenset(ultra.conflicts(engine.d))


def refresh(engine):
    with engine.mu:
        target = key(engine)
        if len(target[0]) <= intelligence.MINIMUM or getattr(engine,"report_key",None)==target:
            return
    report = assess(*target)
    with engine.mu:
        if key(engine)==target:
            engine.report_key,engine.report = target,report
            getattr(engine,"parent",engine).version = secrets.token_hex(12)


def current(engine):
    if len(engine.d["rows"])<=intelligence.MINIMUM:
        return {"waiting":intelligence.MINIMUM+1-len(engine.d["rows"])}
    return engine.report if getattr(engine,"report_key",None)==key(engine) else None


def loop(*engines):
    while True:
        for engine in engines:
            try:
                refresh(engine)
            except Exception as exc:
                print("长期验证等待重试",type(exc).__name__,flush=True)
        time.sleep(30)


def personal(data):
    """Rescore each locked version against the current results for this account only."""
    held=set(data["integrity"]["held"])
    results=[]
    versions=Counter()
    observed=[]
    for row in data["rows"]:
        issue=row["id"]
        rec=data["records"].get(issue,{})
        pro=rec.get("pro") or {}
        if (issue in held or rec.get("status")!="done" or not pro.get("numbers") or
                rec.get("targetDay",rec.get("actualDay"))!=row["day"]):
            continue
        version=str(pro.get("version","旧版"))
        versions[version]+=1
        score=model.score(pro["numbers"],row)
        obs=pro.get("observer") or {}
        if obs.get("version")==intelligence.OBSERVER_VERSION:
            alt=model.score(obs["numbers"],row)
            observed.append(dict(id=issue,n=score["n"],special=score["special"],
                                 joint=alt["n"],jointSpecial=alt["special"]))
        results.append(dict(id=issue,version=version,n=score["n"],special=score["special"],
                            missed=[x for x in row["balls"][:6] if x not in score["hits"]],
                            hits=score["hits"]))
    tail=results[-60:]
    recent=ultra.accuracy(tail,set())
    prior=ultra.accuracy(results[-120:-60],set())
    low=len(tail)==60 and recent["interval"][1]<recent["chance"]
    decline=(len(results)>=120 and recent["interval"][1]<prior["interval"][0])
    return dict(observer=ultra.paired(observed[-300:],set()), observerVersion=intelligence.OBSERVER_VERSION,
                size=len(results),versions=dict(versions),recent=recent,prior=prior,
                low=low,decline=decline,last=results[-10:][::-1])
