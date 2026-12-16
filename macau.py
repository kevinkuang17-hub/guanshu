"""Merge two unverified public archives. Retain original order and quarantine bad rows."""

import csv, io, re, threading
from datetime import date, datetime, timedelta
from engine import Engine
import auditfeed
import model, source, schedule


def _details(cols):
    if len(cols) < 30:
        return {}
    z = cols[9:16]
    waves = [{"red": "红", "blue": "蓝", "green": "绿"}.get(k, "") for k in cols[16:23]]
    e = cols[23:30]
    if (
        not all(len(k) == 1 and k in "鼠牛虎兔龙蛇马羊猴鸡狗猪" for k in z)
        or not all(waves)
        or not all(len(k) == 1 and k in "金木水火土" for k in e)
    ):
        return {}
    return dict(zodiac="".join(z), wave="".join(waves), element="".join(e))


def collect(text, t, alt=None):
    found = {}
    rejected = []
    for key, raw in (("macau", text), ("xinao", alt)):
        if not raw:
            continue
        reader = csv.reader(io.StringIO(raw.lstrip("\ufeff")))
        header = next(reader, [])
        if header[:9] not in (
            ["issue", "date", "n1", "n2", "n3", "n4", "n5", "n6", "special"],
            [
                "期号",
                "开奖日期",
                "平码1",
                "平码2",
                "平码3",
                "平码4",
                "平码5",
                "平码6",
                "特码",
            ],
        ):
            raise ValueError("澳门资料表头异常")
        seen = set()
        for f in reader:
            if not f:
                continue
            if len(f) < 9 or not re.fullmatch(r"20[0-9]{5}", f[0]):
                raise ValueError("澳门期号格式异常")
            issue, day = f[:2]
            if issue in seen:
                raise ValueError("同一来源期号重复 " + issue)
            seen.add(issue)
            when = date.fromisoformat(day)
            if day != when.isoformat() or when > t.date():
                raise ValueError("澳门日期异常")
            if not all(re.fullmatch("[0-9]{1,2}", n) for n in f[2:9]):
                raise ValueError("澳门号码格式异常 " + issue)
            nums = list(map(int, f[2:9]))
            if (
                issue[:4] != day[:4]
                or not 1 <= int(issue[-3:]) <= 366
                or (day[:4] != "2020" and issue != when.strftime("%Y%j"))
            ):
                rejected.append(
                    dict(
                        issue=issue,
                        source=key,
                        reason="期号与日期冲突",
                        day=day,
                        order=nums,
                    )
                )
                continue
            if len(set(nums)) != 7 or not all(1 <= n <= 49 for n in nums):
                rejected.append(
                    dict(
                        issue=issue,
                        source=key,
                        reason="号码重复或越界",
                        day=day,
                        order=nums,
                    )
                )
                continue
            balls = sorted(nums[:6]) + nums[6:]
            if issue in found:
                old = found[issue]
                if old["day"] != day or old["balls"] != balls:
                    raise ValueError("澳门两库结果冲突 " + issue)
                old["sources"].append(key)
            else:
                found[issue] = dict(
                    id=issue[2:4] + "/" + issue[4:],
                    day=day,
                    market="MO",
                    balls=balls,
                    order=nums,
                    sources=[key],
                    **(_details(f) if key == "macau" else {}),
                )
    rows = [found[k] for k in sorted(found)]
    if len(rows) < 124:
        raise ValueError("澳门资料量不足")
    gaps = []
    for x, y in zip(rows, rows[1:]):
        a = date.fromisoformat(x["day"])
        b = date.fromisoformat(y["day"])
        if a >= b:
            raise ValueError("澳门日期倒序")
        if a.year == 2020:
            if b.year == 2020 and int(y["id"][3:]) != int(x["id"][3:]) + 1:
                raise ValueError("澳门早期期号不连续")
        elif b != a + timedelta(days=1):
            if a == date(2023, 1, 3) and b == date(2023, 1, 5):
                gaps.append("2023004")
            else:
                raise ValueError(
                    "澳门第三方序列缺期 " + (a + timedelta(days=1)).strftime("%Y%j")
                )
    if rejected and any(
        x["issue"] not in found and x["issue"] not in gaps for x in rejected
    ):
        raise ValueError("澳门存在未解决的异常记录")
    previous = date.fromisoformat(rows[-1]["day"])
    projected = previous + timedelta(days=1)
    nxt = dict(
        id=projected.strftime("%y/%j"),
        market="MO",
        day=projected.isoformat(),
        close=datetime.combine(projected, datetime.min.time(), tzinfo=source.HK)
        .replace(hour=12, minute=5)
        .isoformat(),
        inferred=True,
    )
    return rows, nxt, dict(rejected=rejected, gaps=gaps, alternate=bool(alt))


def parse(text, t):
    rows, n, _ = collect(text, t)
    return rows, n


class Research(Engine):
    def __init__(self, parent):
        self.parent = parent
        self.mu = parent.mu
        self.running = threading.Lock()
        self.last_attempt = self.wait = self.failures = 0
        self.d = parent.d.setdefault(
            "research",
            dict(
                rows=[],
                upcoming=None,
                config=model.DEFAULT,
                records={},
                logs=[],
                last=None,
                error="",
                checked=0,
                saved=None,
                corrections=[],
                drafts=[],
                paused=False,
            ),
        )

        schedule.refresh_mo(self.d, source.now())

    def profile(self, who):
        if who is None or self.parent.d["accounts"][who]["admin"]:
            return self.d
        return self.parent.d["accounts"][who].setdefault(
            "research_profile", dict(config=dict(model.DEFAULT, exclude=[]), records={}, drafts=[])
        )

    def profiles(self):
        yield self.d, True
        for name, u in self.parent.d["accounts"].items():
            if not u["admin"]:
                yield self.profile(name), u["enabled"]

    def save(self):
        self.parent.save()

    def backup(self, t):
        self.d["saved"] = self.parent.d.get("saved")

    def load(self):
        raw = auditfeed.fetch(self, "macau")
        try:
            alt = auditfeed.fetch(self, "xinao")
        except (OSError, ValueError):
            alt = None
        t = source.now()
        rows, n, self.pendingReport = collect(raw, t, alt)
        return rows, n, t

    def ingest(self, rows, n, t):
        schedule.bind_mo(n, self.d.get("reference", {}), self.d.get("upcoming"), t)
        super().ingest(rows, n, t)
        self.d["coverage"] = getattr(self, "pendingReport", {})
        self.pendingReport = {}

    def step(self, t):
        n = self.d.get("upcoming")
        if n and n.get("saleStop"):
            self.d.setdefault("stops", {})[n["id"]] = n["saleStop"]
            if schedule.reminder(n, t):
                self.log(t, n["id"] + " 已进入停售前 30 分钟，站内提醒已开启")
            self.d["salePhase"] = ("locked" if t >= datetime.fromisoformat(n["saleStop"])
                                   else "notice" if n.get("notified") else "waiting")
        else:
            self.d.pop("salePhase", None)
        super().step(t)

    def reconcile(self, pf, enabled, t, prev, index, n, rows, before):
        # No official close time. Match only by this feed's exact validated issue + day.
        return super().reconcile(pf, enabled, t, prev if prev and prev.get("saleStop") else None, index, n, rows, before)
