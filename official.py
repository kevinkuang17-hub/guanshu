"""Observe the public HKJC rule index and the three reviewed documents. No remote code or dynamic URLs."""

from hashlib import sha256
from urllib.request import Request, build_opener
from datetime import datetime
import re, time
import source

ROOT = "https://www.hkjc.com/chinese/betting/"
INDEX = ROOT + "betting_rule.aspx"
PATH = ROOT + "template_betting_rule_files/pdf_ch/"
DOCUMENTS = {
    "Lotteries_Rule_1_Chi_20260330.pdf": "9aebd51e9bd266f47842ba60f03ca193a6f55219015fdaafdf581bd2b2d6dd43",
    "Lotteries_Rule_2_Chi_20260330.pdf": "817dc2fcc0c7a27eb6f5e2264b882458290f5a2426c516c0b3a8bc3eb7b957c8",
    "Lotteries_Rule_3_Chi.pdf": "f6ec1a01344af7cbcfffea7b3c2faecd10008122e0d0c5ba659b0535e026520b",
}


def read(url):
    req = Request(url, headers={"User-Agent": "GuanShu-Private/3.1.0"})
    with build_opener(source.FixedOrigin()).open(req, timeout=12) as resp:
        data = resp.read(2000001)
    if len(data) > 2000000:
        raise ValueError("文件过大")
    return data


def check():
    try:
        page = read(INDEX).decode("utf8", "ignore")
        names = set(re.findall(r"Lotteries_Rule_\d+_Chi[\w-]*\.pdf", page))
        if not names:
            return "unavailable"
        if names != set(DOCUMENTS):
            return "changed"
        for filename, digest in DOCUMENTS.items():
            data = read(PATH + filename)
            if not data.startswith(b"%PDF-"):
                return "unavailable"
            if sha256(data).hexdigest() != digest:
                return "changed"
        return "same"
    except Exception:
        return "unavailable"


def refresh(e):
    before = e.d.get("official", {})
    t = source.now()
    mo_prior = e.d.get("research", {}).get("authority", {})
    retry = any(x["state"] == "unavailable" for x in mo_prior.get("checks", []))
    if before.get("at") and ("research" not in e.d or mo_prior):
        ts = datetime.fromisoformat(before["at"])
        if t.date() == ts.date() and (
            (before["state"] != "unavailable" and not retry)
            or (t - ts).total_seconds() < 21600
        ):
            return
    import auditfeed

    ref = auditfeed.reference() if "research" in e.d else {}
    state = check()
    verify_mo = auditfeed.authority() if "research" in e.d else None
    notices = (
        auditfeed.notices(e.d["research"].get("notices", {}))
        if "research" in e.d
        else {}
    )
    stamp = source.now().isoformat(timespec="seconds")
    with e.mu:
        if notices:
            mo = e.d["research"]
            prior = mo.get("reference", {})
            if any(prior.get(k) != ref.get(k) for k in ("ok", "slots", "replay")):
                mo.setdefault("alerts", []).insert(
                    0, dict(at=stamp, text="新澳门第三方时间参考更新，请核对来源")
                )
            mo["reference"] = ref
            import schedule
            schedule.refresh_mo(mo, source.now())
            mo["authority"] = verify_mo
            if (
                mo_prior.get("checks") != verify_mo["checks"]
                or mo.get("notices") != notices
            ):
                alerts = mo.setdefault("alerts", [])
                alerts.insert(
                    0, dict(at=stamp, text="澳门政府或博监局公告监测状态更新，请复核")
                )
                del alerts[60:]
            mo["notices"] = notices
        e.d["official"] = dict(
            at=stamp,
            state=state,
            changed=state == "changed"
            or (state == "unavailable" and before.get("changed", False)),
        )
        e.log(
            t,
            "赛马会规例文件"
            + {
                "same": "与核阅版本相同",
                "changed": "发生变化，请核实条款",
                "unavailable": "暂时无法核验",
            }[state],
            state == "same",
        )
        e.save()


def loop(e):
    while True:
        try:
            refresh(e)
        except Exception:
            with e.mu:
                e.d["error"] = "规例检查状态写入失败，请检查磁盘权限"
        time.sleep(1800)
