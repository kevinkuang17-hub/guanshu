import os, secrets, json, threading, time, hashlib
from datetime import datetime, timedelta
from pathlib import Path
from urllib.error import HTTPError
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
import auditfeed, ledger, maxcheck
import drawlive, tomorrow
import model, source, schedule, intelligence, rolling, settlement


def encode(v):
    return json.dumps(v, ensure_ascii=False, separators=(",", ":")).encode()


def atomic(path, raw):
    tmp = path.with_suffix(".tmp")
    with tmp.open("wb") as fd:
        fd.write(raw)
        fd.flush()
        os.fsync(fd.fileno())
    os.replace(tmp, path)
    # Persist the directory entry too, so the rename survives a host crash.
    if hasattr(os, "O_DIRECTORY"):
        directory = os.open(path.parent, os.O_RDONLY | os.O_DIRECTORY)
        try:
            os.fsync(directory)
        finally:
            os.close(directory)


def iso(t):
    return t.isoformat(timespec="seconds")


def cutoff(n):
    return ledger.deadline(n)



class Engine:
    def __init__(self, root):
        self.root = Path(root)
        self.root.mkdir(mode=0o700, parents=True, exist_ok=True)
        self.mu = threading.RLock()
        self.running = threading.Lock()
        self.last_attempt = 0
        self.wait = 0
        self.failures = 0
        self.version = secrets.token_hex(12)
        self.path = self.root / "state.bin"
        key = self.root / "local.key"
        if not key.exists():
            if self.path.exists():
                raise RuntimeError("密钥丢失，请从备份恢复")
            atomic(key, secrets.token_bytes(32))
        self.cipher = AESGCM(key.read_bytes())
        self.d = (
            self.decrypt(self.path.read_bytes())
            if self.path.exists()
            else dict(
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
            )
        )

        for k in ("accounts", "invites"):
            self.d.setdefault(k, {})
        self.d.setdefault("audit", [])

    def profiles(self):
        yield self.d, True
        for u in self.d["accounts"].values():
            if not u["admin"]:
                yield u["profile"], u["enabled"]

    def profile(self, who):
        if who is None or self.d["accounts"][who]["admin"]:
            return self.d
        return self.d["accounts"][who]["profile"]

    def decrypt(self, b):
        return json.loads(self.cipher.decrypt(b[:12], b[12:], b"guanshu-1"))

    def save(self):
        nonce = secrets.token_bytes(12)
        atomic(
            self.path, nonce + self.cipher.encrypt(nonce, encode(self.d), b"guanshu-1")
        )

        self.version = secrets.token_hex(12)

    def log(self, stamp, msg, ok=True):
        self.d["logs"].insert(0, dict(time=iso(stamp), text=msg, ok=ok))
        del self.d["logs"][2000:]

    def backup(self, t):
        if self.d["saved"] == t.date().isoformat() or (
            not self.d["rows"] and not self.d["accounts"]
        ):
            return
        name = t.date().isoformat()
        target = self.root / ("backup-" + name + ".bin")
        data = self.path.read_bytes()
        atomic(target, data)
        if self.decrypt(target.read_bytes()) != self.d:
            raise IOError("备份校验失败")
        self.d["saved"] = name
        self.log(t, "本地加密备份已校验")
        for p in sorted(self.root.glob("backup-????-??-??.bin"))[:-30]:
            p.unlink()
        self.save()

    def snap(self, t, profile):
        d = self.d
        n = d["upcoming"]
        c = profile["config"]
        pred = model.run(d["rows"], n, c, limit=1)["next"]
        inputs = d["rows"][-(c["window"] + 24) :]
        return dict(
            pro=intelligence.prediction(d["rows"], n, c),
            targetDay=n["day"],
            timing=schedule.opening(n, iso(t)),
            time=iso(t),
            id=n["id"],
            close=n["close"],
            model=model.VERSION,
            config=c,
            picks=pred["picks"],
            rank=pred["rank"],
            specialRank=pred["specialRank"],
            weight=pred["weight"],
            first=pred["first"],
            sourceKeys=sorted(set(k for r in inputs for k in r["sources"])),
            dataTime=d["last"],
            last=pred["last"],
            stats=[pred["counts"], pred["special"]],
            digest=hashlib.sha256(
                encode([[r["id"], r["balls"]] for r in inputs])
            ).hexdigest(),
        )

    def step(self, t):
        for p, enabled in self.profiles():
            if enabled:
                tomorrow.prepare(p,self.d,t)
                self.step_one(t, p)

    def step_one(self, t, pf):
        d = self.d
        n = d["upcoming"]
        if not n or n.get("conflict") or n["id"] in pf["records"] or d["paused"]:
            return
        end = cutoff(n)
        if t >= end:
            pf["records"][n["id"]] = dict(id=n["id"], time=iso(t), status="missed")
            self.log(t, n["id"] + " 超过截止时间，未补写预判", False)
            return
        if (
            d["error"]
            or not d["last"]
            or abs((t - datetime.fromisoformat(d["last"])).total_seconds()) > 600
        ):
            return
        # Generate only when inputs changed, or exactly when freezing.
        freeze = n.get("inferred") or t >= end - timedelta(minutes=25)
        prior = pf["drafts"][-1] if pf["drafts"] else None
        if (
            not freeze
            and prior
            and prior["id"] == n["id"]
            and prior["config"] == pf["config"]
            and prior["close"] == n["close"]
            and pf.get("evaluated") == d["last"]
            and prior["model"] == model.VERSION
            and "pro" in prior
        ):
            return
        p = self.snap(t, pf)
        schedule.prepare(pf, n, iso(t), d["rows"], p)
        pf["evaluated"] = d["last"]
        if not pf["drafts"] or any(
            p[k] != pf["drafts"][-1].get(k)
            for k in ("id", "digest", "config", "close", "model", "pro")
        ):
            pf["drafts"].append(p)
            self.log(t, n["id"] + " 已自动保存预判草稿")
        if freeze:
            pf["records"][n["id"]] = dict(p, status="locked")
            self.log(t, n["id"] + " 已锁定预判和随机对照")

    def ingest(self, rows, n, t):
        rolling.validate(rows, n, t)
        d = self.d
        index = {r["id"]: r for r in rows}
        before = d["rows"]
        previous = {r["id"]: r for r in before}
        changes = []
        for old in before:
            r = index.get(old["id"])
            if not r:
                raise ValueError("来源缺失已有期次 " + old["id"])
            if (
                old.get("dividends")
                and "dividends" not in r
                and not ({"current", "history"} & set(r["sources"]))
                and old["day"] == r["day"]
                and old["balls"] == r["balls"]
            ):
                r["dividends"] = old["dividends"]
            if old["balls"] != r["balls"] or old["day"] != r["day"]:
                if not (rolling.dual(r)):
                    raise ValueError("开奖记录变化，等待双源确认 " + old["id"])
                changes.append(dict(time=iso(t), old=old, new=r))
        for r in rows:
            old = previous.get(r["id"])
            stamp = iso(t)
            r["firstSeen"] = old.get("firstSeen", stamp) if old else stamp
            r["seenBy"] = dict(old.get("seenBy", {})) if old else {}
            for key in r["sources"]:
                r["seenBy"].setdefault(key, stamp)
            r["changed"] = (
                old.get("changed", stamp)
                if old and old["balls"] == r["balls"] and old["day"] == r["day"]
                else stamp
            )
        prev = d["upcoming"]
        if prev and prev["id"] not in index and (not n or n["id"] != prev["id"]):
            raise ValueError("上期期号仍待确认")
        d["corrections"].extend(changes)
        d.update(
            rows=rows,
            upcoming=n,
            last=iso(t),
            error="",
            paused=False,
            checked=sum(rolling.dual(r) for r in rows),
        )
        for pf, enabled in self.profiles():
            self.reconcile(pf, enabled, t, prev, index, n, rows, before)
        settlement.sync(
            getattr(self, "parent", self).d["accounts"],
            index,
            "MO" if hasattr(self, "parent") else "HK",
            iso(t),
        )
        self.step(t)
        if schedule.due(d, t):
            d["reviewed"] = t.date().isoformat()
            self.log(
                t,
                "每日 08:00 复核完成 · "
                + (n["id"] + "，保留已锁定版本" if n else "等待有效日程"),
            )
        self.log(
            t,
            f"同步至 {rows[-1]['id']} 期，新增 {len(rows) - len(before)} 期，更正 {len(changes)} 期",
        )

    def reconcile(self, pf, enabled, t, prev, index, n, rows, before):
        schedule.verify_early(pf, n, index)
        if prev and prev["id"] in index and t < cutoff(prev):
            rec = pf["records"].get(prev["id"])
            if rec and rec.get("picks"):
                rec["status"] = "invalid"
                self.log(t, prev["id"] + " 提前收到结果，排除异常期次", False)
        if n and prev and prev["id"] == n["id"] and n["close"] != prev["close"]:
            self.log(t, n["id"] + " 日程变更，保留原锁定记录")
            if t >= cutoff(prev) and n["id"] not in pf["records"]:
                pf["records"][n["id"]] = dict(id=n["id"], time=iso(t), status="missed")
            rec = pf["records"].get(n["id"])
            if (
                rec
                and rec.get("picks")
                and datetime.fromisoformat(rec["time"]) >= cutoff(n)
            ):
                rec["status"] = "invalid"
        for r in rows:
            if (
                enabled
                and before
                and r["id"] > before[-1]["id"]
                and r["id"] not in pf["records"]
            ):
                pf["records"][r["id"]] = dict(id=r["id"], time=iso(t), status="missed")
            rec = pf["records"].get(r["id"])
            if not rec or rec["status"] in ("missed", "invalid"):
                continue
            intended = rec.get("targetDay", rec["close"][:10])
            if intended != r["day"]:
                rec["status"] = "invalid"
                rec["reason"] = "实际开奖日期与锁定日程不符"
                self.log(t, r["id"] + " 实际日期与锁定日程不符，已剔除", False)
                continue
            rec.update(actualDay=r["day"], actualSources=r["sources"])
            scores = {k: model.score(p, r) for k, p in rec["picks"].items()}
            pro = rec.get("pro")
            match = model.score(pro["numbers"], r) if pro else None
            base = model.score(pro["control"], r) if pro else None
            if (
                rec["status"] == "locked"
                or rec.get("actual") != r["balls"]
                or rec.get("scores") != scores
                or (
                    pro
                    and (
                        rec.get("advancedScore") != match
                        or rec.get("advancedControl") != base
                    )
                )
            ):
                if rec["status"] == "done":
                    rec["revisions"] = rec.get("revisions", 0) + 1
                rec.update(
                    status="done",
                    actual=r["balls"],
                    scored=iso(t),
                    scores=scores,
                )
                if rec.get("pro"):
                    candidate = rec["pro"]
                    rec["advancedScore"] = model.score(candidate["numbers"], r)
                    rec["advancedControl"] = model.score(candidate["control"], r)
                self.log(t, r["id"] + " 已自动核对并保存命中记录")

    def load(self):
        files = auditfeed.batch(self, source.FEEDS)
        t = source.now()
        rows, n = source.parse(files, t)
        return rows, n, t

    def sync(self):
        if not self.running.acquire(False):
            return
        try:
            try:
                started=time.monotonic()
                self.batch, self.inputs = {}, {}
                rows, n, t = self.load()
                with self.mu:
                    self.ingest(rows, n, t)
                    auditfeed.commit(self, rows, n, t)
                self.failures = 0
                remain = (cutoff(n) - t).total_seconds() if n else 0
                self.wait = (
                    120
                    if -5400 < remain <= 2100
                    else min(1800, max(60, remain - 1800))
                    if remain > 2100
                    else 900
                )
                if n and n.get("inferred") and not n.get("saleStop"):
                    self.wait = (
                        300
                        if n["day"] <= t.date().isoformat()
                        and (t.hour >= 21 or n["day"] < t.date().isoformat())
                        else 1800
                    )
                self.wait = schedule.delay(source.now(), self.wait)
            except Exception as exc:
                t = source.now()
                bad = isinstance(exc, (KeyError, ValueError, IndexError, TypeError))
                msg = (
                    str(exc)[:100]
                    if type(exc) == ValueError
                    else ("来源格式异常" if bad else "网络或来源暂不可用")
                )
                self.wait = [60, 300, 900][min(2, self.failures)]
                if isinstance(exc, HTTPError):
                    msg = "来源返回 HTTP " + str(exc.code)
                    if exc.code in (403, 429, 401):
                        self.wait = source.retry_after(exc.headers)
                self.failures += 1
                with self.mu:
                    self.d["error"] = msg
                    alerts = self.d.setdefault("alerts", [])
                    if not alerts or alerts[0]["text"] != msg:
                        alerts.insert(0, dict(at=iso(t), text=msg))
                    del alerts[60:]
                    for k, v in self.batch.items():
                        if not v.get("ok"):
                            self.d.setdefault("feeds", {}).setdefault(k, {}).update(
                                ok=False, attempt=v["at"]
                            )
                    self.d["paused"] |= bad
                    self.log(t, msg + "，保留上次成功记录", False)
            with self.mu:
                history = self.d.setdefault("health", [])
                history.append(dict(at=iso(source.now()), ok=not self.failures,
                                    ms=round((time.monotonic()-started)*1000),
                                    mirror=any(item.get("mirror") for item in self.batch.values()),
                                    partial=any(not item.get("ok") for item in self.batch.values())))
                del history[:-24]
                self.save()
                try:
                    self.backup(t)
                except Exception:
                    self.log(t, "备份失败，请检查磁盘空间与权限", False)
                    self.save()
        finally:
            self.last_attempt = time.monotonic()
            self.running.release()

    def update(self, c, who=None):
        c = model.preferences(c)
        with self.mu:
            t = source.now()
            self.profile(who)["config"] = c
            self.log(t, "偏好已更新，已锁定的记录保持原样")
            self.step(t)
            self.save()

    def loop(self):
        while True:
            try:
                if time.monotonic() >= self.last_attempt + self.wait:
                    self.sync()
                with self.mu:
                    prior_phase = self.d.get("salePhase")
                    before = sum(
                        len(p["records"]) + len(p["drafts"]) + sum(map(len,p.get("tomorrow",{}).values())) for p, _ in self.profiles()
                    )
                    self.step(source.now())
                    if (
                        sum(
                            len(p["records"]) + len(p["drafts"]) + sum(map(len,p.get("tomorrow",{}).values()))
                            for p, _ in self.profiles()
                        )
                        != before or prior_phase != self.d.get("salePhase")
                    ):
                        self.save()
            except Exception:
                with self.mu:
                    self.d["error"] = "本地写入失败，请检查磁盘和权限"
            time.sleep(15)

    def view(self, who=None):
        with self.mu:
            pf = self.profile(who)
            d = dict(
                self.d, config=pf["config"], records=pf["records"], drafts=pf["drafts"]
            )
            data = {
                k: d[k]
                for k in (
                    "rows",
                    "last",
                    "error",
                    "config",
                    "checked",
                    "saved",
                    "paused",
                    "records",
                )
            }
            data.update(
                feeds=d.get("feeds", {}),
                alerts=d.get("alerts", [])[:20],
                issue=d.get("upcoming"),
                authority=d.get("authority", {}),
                salePhase=d.get("salePhase"),
                reference=d.get("reference", {}),
                notices=d.get("notices", {}),
                calibration=rolling.calibrated(pf["records"]),
                flashes=self.d.get("flashes", {}), watch=self.d.get("watch", {}),
                maxChecks=maxcheck.summary(self.d),
                maxLive=maxcheck.live(pf["records"]),
                health=d.get("health", []),
                lab=intelligence.analyse(d["rows"], pf["config"]),
                coverage=d.get("coverage", {}),
                roll=rolling.run(d["rows"], pf["config"]),
                revisions=[
                    dict(
                        time=c["time"],
                        id=c["old"]["id"],
                        before=c["old"]["balls"],
                        after=c["new"]["balls"],
                        oldDay=c["old"]["day"],
                        newDay=c["new"]["day"],
                    )
                    for c in d["corrections"][-50:]
                ],
                pro=None,
                failureCount=self.failures,
                ahead=pf.get("ahead", {}),
                following=schedule.following(d["upcoming"]) if d["upcoming"] else None,
                reviewed=d.get("reviewed"),
                ranges=model.RANGES,
                originMap={
                    key: source.ROOT + value
                    for key, value in (
                        source.MO_FEEDS if hasattr(self, "parent") else source.FEEDS
                    ).items()
                },
                lastDrafts={
                    x["id"]: {
                        "time": x["time"],
                        "numbers": x["picks"][x["config"]["mode"]],
                    }
                    for x in d["drafts"]
                    if x["id"] not in pf["records"]
                    or pf["records"][x["id"]]["status"] == "missed"
                },
                logs=[
                    l
                    for l in d["logs"]
                    if who is None
                    or not any(w in l["text"] for w in ("预判", "偏好", "核对", "重算"))
                ][:100],
                draftCount=len(d["drafts"]),
                correctionCount=len(d["corrections"]),
                retry=max(0, int(self.last_attempt + self.wait - time.monotonic())),
                syncing=self.running.locked(),
            )
            if d["rows"]:
                n = d["upcoming"]
                data.update(model.run(d["rows"], n, d["config"]))
                if n:
                    rec = d["records"].get(n["id"])
                    draft = next((x for x in pf["drafts"] if x["id"] == n["id"]), None)
                    if draft:
                        data["initial"] = dict(
                            time=draft["time"],
                            numbers=draft["picks"][draft["config"]["mode"]],
                            timing=schedule.opening(n, draft["time"]),
                        )

                    if rec and rec["status"] == "locked":
                        data["pro"] = rec.get("pro")
                        data["next"].update(
                            rank=rec["rank"],
                            specialRank=rec["specialRank"],
                            picks=rec["picks"],
                            weight=rec["weight"],
                            first=rec["first"],
                            last=rec["last"],
                            counts=rec["stats"][0],
                            special=rec["stats"][1],
                            frozen=rec["config"],
                        )
                    elif d["paused"] or d["error"] or source.now() >= cutoff(n) or rec:
                        data["next"] = None
                    else:
                        data["pro"] = intelligence.prediction(
                            d["rows"], n, pf["config"]
                        )
            return json.loads(encode(data))
