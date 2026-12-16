"""Read-only draw integrity and timing, shared across accounts. No ticket data in metrics."""
from datetime import datetime
from math import ceil


def conflicts(state):
    # A temporary outage must not clear an observed conflict.
    ids = {issue for c in state.get("checks",state.get("maxChecks",{})).values()
           for issue in c.get("conflictIds",())}
    flashes = state.get("flashes",{})
    for r in state["rows"]:
        f = flashes.get(r["id"])
        if f and (r["day"] != f["day"] or r["balls"] != f["balls"]):
            ids.add(r["id"])
    return ids


def latency(start, end):
    if not end:
        return None
    gap = (datetime.fromisoformat(end)-datetime.fromisoformat(start)).total_seconds()
    return int(gap) if gap >= 0 else None


def dashboard(state):
    held = conflicts(state)
    rows = {r["id"]:r for r in state["rows"]}
    samples = []
    for issue,f in sorted(state.get("flashes",{}).items(),reverse=True)[:30]:
        base = rows.get(issue,{})
        samples.append(dict(id=issue, opened=f["opened"], seen=f["seen"],
                            archived=base.get("firstSeen"), via=f.get("via","latest"),
                            seconds=latency(f["opened"],f["seen"]),
                            archiveSeconds=latency(f["opened"],base.get("firstSeen")),
                            status="hold" if issue in held else "match" if base else "waiting"))
    values=sorted(s["seconds"] for s in samples if s["seconds"] is not None)
    return dict(held=sorted(held,reverse=True),samples=samples,count=len(values),
                p50=values[ceil(len(values)*.5)-1] if values else None,
                p95=values[ceil(len(values)*.95)-1] if values else None,
                within60=sum(v<=60 for v in values))


def audit(tickets, held):
    for t in tickets:
        p=t.get("posting") or {}
        r=t.get("receipt") or {}
        if t["issue"] in held:
            t["hold"]="来源冲突"
        elif p.get("state")=="date":
            t["hold"]="日期不符"
        elif r and (not p or r.get("version")!=p.get("version") or
                    r.get("currency",t["currency"])!=t["currency"]):
            t["hold"]="实收版本待复核"
        elif r and p.get("due") is not None and p["due"]!=r["amount"]:
            t["difference"]=r["amount"]-p["due"]
