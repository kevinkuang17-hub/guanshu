"""Local accounts, password + TOTP, token lifecycle and access checks."""

import base64, hashlib, hmac, re, secrets, struct, time
from urllib.parse import quote
from datetime import datetime
import qrcode
import auditfeed
import source, model, ledger, schedule, json, intelligence, settlement
import drawlive, ultra, longrun, tomorrow
from engine import iso
from scanlogin import ScanLogin


def digest(value):
    return hashlib.sha256(value.encode()).hexdigest()


def password(p, salt):
    return hashlib.scrypt(
        p.encode(),
        salt=bytes.fromhex(salt),
        n=2**15,
        r=8,
        p=3,
        maxmem=64 * 1024 * 1024,
        dklen=32,
    ).hex()


def makepw(p):
    if not isinstance(p, str) or not 12 <= len(p) <= 128 or not p.strip():
        raise ValueError("密码需为 12 至 128 个字符")
    salt = secrets.token_hex(16)
    return dict(salt=salt, hash=password(p, salt))


def otp(secret, counter):
    raw = hmac.digest(base64.b32decode(secret), struct.pack(">Q", counter), "sha1")
    offset = raw[-1] & 15
    return (
        f"{(int.from_bytes(raw[offset : offset + 4], 'big') & 0x7FFFFFFF) % 1000000:06}"
    )


def verify(secret, value, last):
    counter = int(time.time()) // 30
    for tick in [counter, counter - 1, counter + 1]:
        if tick > last and secrets.compare_digest(
            otp(secret, tick).encode(), value.encode()
        ):
            return tick
    return None


def qr(secret, name):
    uri = (
        "otpauth://totp/Guanshu:"
        + quote(name, safe="")
        + "?secret="
        + secret
        + "&issuer=Guanshu&digits=6&period=30"
    )
    q = qrcode.QRCode(border=4)
    q.add_data(uri)
    matrix = q.get_matrix()
    return ["".join("1" if v else "0" for v in row) for row in matrix]


class Denied(Exception):
    pass


class Forbidden(Exception):
    pass


class Slow(Exception):
    def __init__(self, seconds):
        self.seconds = max(1, int(seconds + 0.999))
        super().__init__(f"验证尝试过多，请在 {self.seconds} 秒后重试")


IDLE = (5, 10, 15, 30, 60, 120)
HOURS = (1, 2, 4, 8, 12)
WRITES = {
    "/forecast": "forecast", "/ticket": "ledger", "/receipt": "ledger",
    "/budget": "budget", "/ceiling": "budget",
    "/currency": "preferences", "/config": "preferences",
}
RIGHTS = ("forecast", "ledger", "budget", "preferences", "export")


def permissions(u):
    if u.get("admin"):
        return list(RIGHTS)
    allowed = u.get("permissions", RIGHTS)
    return [k for k in RIGHTS if k in allowed and (k == "export" or not u.get("readonly"))]


def duration(value, choices, cap):
    if str(value) not in [str(n) for n in choices if n <= cap]:
        raise ValueError("退出时间超出可选范围")
    return int(value)


GUARDS = ("watermark", "shield", "capture")


def protections(body):
    flags = body.get("guards", list(GUARDS))
    if not isinstance(flags, list) or any(k not in GUARDS for k in flags):
        raise ValueError("屏幕保护设置无效")
    return [k for k in GUARDS if k in flags]


def policy(body):
    role = body.get("role", "member")
    if role not in ("reader", "member"):
        raise ValueError("成员角色无效")
    grants = body.get("permissions", list(RIGHTS))
    if not isinstance(grants, list) or any(k not in RIGHTS for k in grants):
        raise ValueError("权限无效")
    minutes = duration(body.get("minutes", 15), IDLE, max(IDLE))
    hours = duration(body.get("hours", 12), HOURS, max(HOURS))
    return dict(guards=protections(body), readonly=role == "reader", permissions=[k for k in RIGHTS if k in grants],
                idle=minutes, hours=hours, idleCap=minutes, hoursCap=hours)


def access_info(u):
    return dict(guards=protections(u), permissions=permissions(u), idle=u.get("idle", 15), hours=u.get("hours", 12),
                idleCap=u.get("idleCap", max(IDLE)), hoursCap=u.get("hoursCap", max(HOURS)))


class Accounts:
    """Methods are serialized by the engine's RLock. Only public fields leave view()."""

    def __init__(self, e):
        self.e = e
        from macau import Research

        self.mo = Research(e)
        self.users = e.d["accounts"]
        for u in self.users.values():
            u.setdefault("alias", secrets.token_hex(4))
        changed = False
        for market, region in (("HK", e), ("MO", self.mo)):
            changed |= settlement.sync(
                self.users,
                {r["id"]: r for r in region.d["rows"]},
                market,
                iso(source.now()),
            )
        if changed:
            e.save()
        self.invites = e.d["invites"]
        self.boot = secrets.token_urlsafe(32) if not self.users else ""
        self.pending = {}
        self.sessions = {}
        self.scan_login = ScanLogin()
        self.fail = e.d.setdefault("authFailures", {})
        self.dummy = makepw(secrets.token_urlsafe(24))

    def event(self, name, label):
        a = self.e.d["audit"]
        a.insert(0, {"time": iso(source.now()), "name": name, "label": label})
        del a[1500:]

    def prune(self):
        t = time.time()
        self.pending = {k: v for k, v in self.pending.items() if v["until"] > t}
        self.sessions = {
            k: v
            for k, v in self.sessions.items()
            if v["until"] > t and t - v["active"] < 60 * self.users[v["name"]].get("idle", 15)
        }
        for key in list(self.fail):
            if self.fail[key]["expires"] <= t:
                del self.fail[key]
        for k in list(self.invites):
            if self.invites[k]["until"] <= t:
                del self.invites[k]

    def throttle(self, k):
        self.prune()
        now = time.time()
        for key in (digest(k), "*"):
            until = self.fail.get(key, {}).get("until", 0)
            if until > now:
                raise Slow(until - now)

    def reject(self, k):
        now = time.time()
        for key, threshold in ((digest(k), 5), ("*", 30)):
            record = self.fail.setdefault(key, {})
            count = record.get("count", 0) + 1 if record.get("window", 0) > now else 1
            if key == "*":
                recent = [stamp for stamp in record.get("recent", []) if now - stamp < 300]
                recent.append(now)
                count = len(recent)
                record["recent"] = recent
            record.update(count=count, window=now+300, expires=now+300)
            if count >= threshold:
                level = 0 if key == "*" else min(4, record.get("level", -1) + 1)
                delay = min(3600, 300 * 2**level)
                if key == "*":
                    # Smooth bursts across usernames without locking everyone out for five minutes.
                    delay = 10
                    record["recent"] = record["recent"][-30:]
                record.update(count=0, level=level, until=now+delay, expires=now+delay+3600)
            elif "level" in record:
                record["expires"] = now+3600
        if k in self.users:
            self.event(k, "身份验证未通过")
        self.e.save()
        raise ValueError(
            "验证未通过，请检查凭据。动态码仅使用一次，已使用请等待下一组。"
        )

    def checkpw(self, who, p):
        self.throttle(who)
        u = self.users.get(who)
        creds = u["pw"] if u else self.dummy
        ok = hmac.compare_digest(password(p, creds["salt"]), creds["hash"])
        if not ok or not u or not u["enabled"]:
            self.reject(who)
        return u

    def limits(self, token):
        s = self.sessions[digest(token)]
        user = self.users[s["name"]]
        now = time.time()
        return dict(minutes=user.get("idle", 15), remaining=max(0, s["until"] - now),
                    inactive=max(0, now - s["active"]))

    def session(self, who, delegated=False):
        token = secrets.token_urlsafe(32)
        self.sessions[digest(token)] = dict(
            name=who,
            public=secrets.token_hex(5),
            delegated=delegated,
            created=time.time(),
            active=time.time(),
            until=time.time() + self.users[who].get("hours", 12) * 3600,
        )
        if not delegated and self.fail.pop(digest(who), None) is not None:
            self.e.save()
        return token

    def revoke(self, who):
        self.sessions = {k: v for k, v in self.sessions.items() if v["name"] != who}
        self.pending = {k: v for k, v in self.pending.items() if v["name"] != who}

    def identify(self, token, active=False):
        self.prune()
        s = self.sessions.get(digest(token))
        if not s or not self.users[s["name"]]["enabled"]:
            raise Denied("登录已失效，请重新登录")
        if active:
            s["active"] = time.time()
        return s["name"]

    def begin(self, b):
        name = b["name"].strip().lower()
        if not re.fullmatch("[a-z0-9_]{3,24}", name):
            raise ValueError("用户名需为 3 至 24 位英文字母、数字或下划线")
        self.throttle(name)
        mode = b["mode"]
        if mode == "recover":
            u = self.checkpw(name, b["password"])
            proof = digest(b["proof"].strip().upper())
            if proof not in u["codes"]:
                self.reject(name)
            pw = u["pw"]
        else:
            if (
                not self.users
                and mode == "owner"
                and self.boot
                and secrets.compare_digest(b["proof"].encode(), self.boot.encode())
            ):
                proof = digest(self.boot)
            elif (
                mode == "join"
                and name in self.invites
                and secrets.compare_digest(digest(b["proof"].strip()), self.invites[name]["proof"])
            ):
                proof = digest(b["proof"].strip())
                if digest(b["password"].strip()) == proof:
                    raise ValueError("请设置与临时密码不同的新密码")
            else:
                self.reject(name)
            pw = makepw(b["password"])
        secret = base64.b32encode(secrets.token_bytes(20)).decode()
        handle = secrets.token_urlsafe(32)
        self.pending = {k: v for k, v in self.pending.items() if v["name"] != name}
        self.pending[digest(handle)] = dict(
            name=name,
            mode=mode,
            proof=proof,
            secret=secret,
            pw=pw,
            until=time.time() + 600,
        )
        return dict(handle=handle, secret=secret, qr=qr(secret, name))

    def finish(self, b):
        self.prune()
        p = self.pending.get(digest(b["handle"]))
        if not p:
            raise ValueError("绑定已过期，请重新开始")
        name = p["name"]
        self.throttle(name)
        code = b.get("code")
        if not isinstance(code, str) or not re.fullmatch("[0-9]{6}", code):
            self.reject(name)
        counter = verify(p["secret"], code, -1)
        if counter is None:
            self.reject(name)
        mode = p["mode"]
        if mode == "recover":
            u = self.users[name]
            if not u["enabled"] or p["proof"] not in u["codes"] or p["pw"] != u["pw"]:
                self.reject(name)
        else:
            admin = (
                mode == "owner" and not self.users and digest(self.boot) == p["proof"]
            )
            invite = (
                mode == "join" and self.invites.get(name, {}).get("proof") == p["proof"]
            )
            if not (admin or invite) or name in self.users:
                raise ValueError("邀请已失效")
            u = dict(
                alias=secrets.token_hex(4),
                enabled=True,
                admin=admin,
                pw=p["pw"],
                tickets={},
                created=iso(source.now()),
            )
            if not admin:
                u["profile"] = dict(config=dict(model.DEFAULT, exclude=[]), records={}, drafts=[])
                invitation = self.invites[name]
                u.update(access_info(invitation))
                u["readonly"] = invitation.get("readonly", False)
                self.invites.pop(name, None)
            else:
                self.boot = ""
            self.users[name] = u
        self.revoke(name)
        codes = [secrets.token_hex(8).upper() for _ in range(6)]
        u.update(
            secret=p["secret"],
            counter=counter,
            codes=[digest(c) for c in codes],
            last=iso(source.now()),
        )
        self.event(
            name,
            "更换验证器并撤销旧登录" if mode == "recover" else "激活账号并绑定验证器",
        )
        self.e.step(source.now())
        self.mo.step(source.now())
        self.e.save()
        return dict(token=self.session(name), codes=codes, minutes=u.get("idle", 15))

    def login(self, b):
        name = b["name"].strip().lower()
        u = self.checkpw(name, b["password"])
        code = b.get("code")
        if not isinstance(code, str) or not re.fullmatch("[0-9]{6}", code):
            self.reject(name)
        tick = verify(u["secret"], code, u["counter"])
        if tick is None:
            self.reject(name)
        u.update(counter=tick, last=iso(source.now()))
        self.event(name, "密码和动态码验证成功")
        self.e.save()
        return dict(token=self.session(name), minutes=u.get("idle", 15))

    def manage(self, name, b, token=""):
        u = self.users[name]
        op = b["op"]
        if (
            op not in ("privacy", "password", "logoutAll", "export", "endSession", "idle")
            and not u["admin"]
        ):
            raise Forbidden("仅管理员可管理账号")
        if op == "export" and "export" not in permissions(u):
            raise Forbidden("此账号未获授权导出个人数据")
        self.checkpw(name, b["password"])
        code = b.get("code")
        if not isinstance(code, str) or not re.fullmatch("[0-9]{6}", code):
            self.reject(name)
        tick = verify(u["secret"], code, u["counter"])
        if tick is None:
            self.reject(name)
        # Consume before changing permissions, including failed actions.
        u["counter"] = tick
        self.e.save()
        if op == "privacy":
            flags = b.get("personal")
            if not isinstance(flags, list) or any(k not in (*GUARDS, "alias", "hidden", "timed") for k in flags):
                raise ValueError("隐私设置无效")
            u["personal"] = sorted(set(flags))
            self.event(name, "更新个人隐私设置")
            self.e.save()
            return dict(privacy=True)
        if op == "idle":
            minutes = duration(b.get("minutes"), IDLE, u.get("idleCap", max(IDLE)))
            hours = duration(b.get("hours", u.get("hours", 12)), HOURS, u.get("hoursCap", max(HOURS)))
            if "guards" in b:
                if not u["admin"]:
                    raise Forbidden("仅管理员可调整屏幕保护策略")
                u["guards"] = protections(b)
            u.update(idle=minutes, hours=hours)
            current = digest(token)
            self.sessions[current]["active"] = time.time()
            for session in self.sessions.values():
                if session["name"] == name:
                    session["until"] = min(session["until"], session["created"] + hours * 3600)
            self.prune()
            self.event(name, f"自动退出调整为闲置 {minutes} 分钟或登录 {hours} 小时")
            self.e.save()
            if current not in self.sessions:
                return dict(logout=True, expired=True)
            return dict(minutes=minutes, limits=self.limits(token))
        info = {}
        if op == "endSession":
            found = next(
                (
                    k
                    for k, s in self.sessions.items()
                    if s["name"] == name
                    and s["public"] == b.get("target")
                    and k != digest(token)
                ),
                None,
            )
            if not found:
                raise ValueError("其他会话已失效或不可用")
            del self.sessions[found]
            self.event(name, "退出其他指定会话")
            self.e.save()
            return {}
        if op == "export":
            export = dict(at=iso(source.now()), currency=u.get("currency", "HKD"))
            for key, engine in (("HK", self.e), ("MO", self.mo)):
                pf = engine.profile(name)
                own = self.book(name, key)
                export[key] = {
                    k: pf.get(k, {})
                    for k in (
                        "config",
                        "records",
                        "drafts",
                        "budgets",
                        "ahead",
                        "ceilings",
                    )
                }
                export[key].update(
                    tickets=own.get("tickets", {}), manual=own.get("predictions", {})
                )
            self.event(name, "导出自己的研究记录与账本")
            self.e.save()
            return dict(data=json.loads(json.dumps(export)))
        if op in ("password", "logoutAll"):
            if op == "password":
                if b["new"] == b["password"]:
                    raise ValueError("请输入不同的新密码")
                u["pw"] = makepw(b["new"])
            self.revoke(name)
            self.event(
                name, "更改密码并退出所有会话" if op == "password" else "退出所有会话"
            )
            info["logout"] = True
        else:
            target = b["target"].strip().lower()
            if target == name or not re.fullmatch("[a-z0-9_]{3,24}", target):
                raise ValueError("请填写其他有效用户名")
            if op == "invite":
                if target in self.users:
                    raise ValueError("用户名已被使用")
                if target in self.invites:
                    raise ValueError("此用户已待激活。如需重新创建，请先撤回旧邀请")
                settings = policy(b)
                code = secrets.token_urlsafe(18)
                self.invites[target] = dict(proof=digest(code), until=time.time() + 86400, **settings)
                if b.get("delivery") == "temporary":
                    info["temporary"] = code
                else:
                    info["invite"] = code
            elif op == "cancel" and target in self.invites:
                del self.invites[target]
            elif (
                op in ("enable", "disable", "revoke", "reader", "member", "access")
                and target in self.users
                and not self.users[target]["admin"]
            ):
                if op == "access":
                    if not {"role", "permissions", "minutes", "hours", "guards"} <= b.keys():
                        raise ValueError("请完整设置成员权限和退出时间")
                    settings = policy(b)
                    member = self.users[target]
                    settings["idle"] = min(member.get("idle", 15), settings["idleCap"])
                    settings["hours"] = min(member.get("hours", 12), settings["hoursCap"])
                    member.update(settings)
                elif op in ("reader", "member"):
                    self.users[target]["readonly"] = op == "reader"
                    if op == "member":
                        self.users[target]["permissions"] = list(RIGHTS)
                elif op != "revoke":
                    self.users[target]["enabled"] = op == "enable"
                self.revoke(target)
                self.event(
                    target,
                    {
                        "access": "权限或退出时间已调整，请重新登录",
                        "reader": "已切换为只读成员，请重新登录",
                        "member": "已切换为普通成员，请重新登录",
                        "disable": "账号已停用",
                        "enable": "账号已启用",
                        "revoke": "管理员撤销了所有会话",
                    }[op],
                )
            else:
                raise ValueError("操作不可用")
            self.event(
                name,
                dict(
                    access="调整用户权限与退出时间",
                    reader="设为只读成员",
                    member="设为普通成员",
                    invite="新增待激活用户",
                    cancel="撤回邀请",
                    enable="启用账号",
                    disable="停用账号",
                    revoke="撤销会话",
                )[op]
                + " · "
                + target,
            )
        self.e.save()
        return info

    def book(self, name, market):
        u = self.users[name]
        if market == "HK":
            return u
        return u.setdefault("macauBook", {"tickets": {}})

    def view(self, name, market="HK", token=""):
        regional = self.mo if market == "MO" else self.e
        private = self.book(name, market)
        u = self.users[name]
        data = regional.view(name)
        data["integrity"] = ultra.dashboard(data)
        data["tomorrow"] = tomorrow.view(regional.profile(name),data,source.now())
        data["longrun"] = longrun.current(regional)
        data["review"] = longrun.personal(data)
        data["accuracy"] = ultra.assessments(data)
        data["duels"] = drawlive.compare(data, private)
        data.pop("flashes", None)
        n = regional.d["upcoming"]
        data.update(
            me=dict(
                alias=u["alias"],
                name=name,
                admin=u["admin"],
                readonly=u.get("readonly", False),
                canScan=not self.sessions.get(digest(token), {}).get("delegated", False),
                personal=u.get("personal", []),
                **access_info(u),
                created=u["created"],
                last=u["last"],
            ),
            currency=u.get("currency", "HKD"),
            budgets=regional.profile(name).get("budgets", {}),
            ceilings=regional.profile(name).get("ceilings", {}),
            revision=self.e.version,
            market=market,
            official=self.e.d.get("official", {}),
            sessions=[
                dict(
                    id=s["public"],
                    here=k == digest(token),
                    scanned=s.get("delegated",False),
                    created=iso(datetime.fromtimestamp(s["created"], source.HK)),
                    active=iso(datetime.fromtimestamp(s["active"], source.HK)),
                )
                for k, s in self.sessions.items()
                if s["name"] == name
            ],
            manual=ledger.personal(private, regional.d["rows"]),
            ledger=ledger.ledger(private, regional.d["rows"], n),
            issue=n,
            today=source.now().date().isoformat(),
            events=[v for v in self.e.d["audit"] if v["name"] == name][:30],
        )
        ultra.audit(data["ledger"], set(data["integrity"]["held"]))
        if u["admin"]:
            data["members"] = [
                dict(name=k, readonly=v.get("readonly", False), enabled=v["enabled"], admin=v["admin"], last=v["last"], **access_info(v))
                for k, v in self.users.items()
            ]
            data["invites"] = [
                dict(name=k, readonly=v.get("readonly", False), until=iso(datetime.fromtimestamp(v["until"], source.HK)))
                for k, v in self.invites.items()
            ]
        return data

    def route(self, path, b, token, active=False, market="HK", revision="", agent=""):
        if market not in ("HK", "MO"):
            raise ValueError("地区无效")
        regional = self.mo if market == "MO" else self.e
        with self.e.mu:
            if path.startswith("/qr/"):
                return self.scan_login.route(self, path, b, token, agent)
            if path == "/public":
                return {"setup": not self.users}
            if path == "/enroll":
                return self.begin(b)
            if path == "/confirm":
                return self.finish(b)
            if path == "/login":
                return self.login(b)
            name = self.identify(token, active)
            if path == "/session":
                return self.limits(token)
            if path in WRITES and WRITES[path] not in permissions(self.users[name]):
                raise Forbidden("此账号无权执行该操作")
            if self.users[name].get("readonly") and path not in (
                "/api", "/evidence", "/logout", "/manage"
            ):
                raise Forbidden("只读成员不能修改研究、账本或偏好设置")
            if path == "/api" and revision == self.e.version:
                return dict(unchanged=True, market=market, limits=self.limits(token))
            private = self.book(name, market)
            if path == "/evidence":
                return auditfeed.detail(regional.d, b.get("issue"))
            if regional.d["paused"] and path in ("/ticket", "/receipt"):
                raise ValueError("来源冲突或资料异常，暂停票据变更和结算，等待复核")
            if path == "/logout":
                self.sessions.pop(digest(token), None)
                return {}
            if path == "/manage":
                return self.manage(name, b, token)
            if path == "/forecast" or path == "/ticket" and not b.get("id"):
                b.setdefault("currency", self.users[name].get("currency", "HKD"))
            if path == "/forecast":
                label = ledger.predict(private, b, regional.d)
                self.event(name, label)
                self.e.save()
            elif path == "/ticket":
                if market == "MO":
                    ledger.guard_ticket(private, b, regional.d, source.now())
                label = ledger.ticket(
                    private, b, regional.d["rows"], regional.d["upcoming"], market
                )
                self.event(name, label)
                self.e.save()
            elif path == "/receipt":
                ticket = private["tickets"].get(b.get("id"), {})
                if not b.get("undo") and ticket.get("issue") in ultra.conflicts(regional.d):
                    raise ValueError("当期来源冲突，待复核后再登记实收")
                label = settlement.receive(private, b, iso(source.now()))
                self.event(name, label)
                self.e.save()
            elif path == "/currency":
                self.users[name]["currency"] = ledger.currency(b["currency"])
                self.e.save()
            elif path == "/ceiling":
                currency = ledger.currency(b["currency"])
                limits = regional.profile(name).setdefault("ceilings", {})
                if b.get("clear") is True:
                    limits.pop(currency, None)
                else:
                    limits[currency] = intelligence.ceiling(b["value"])
                self.e.save()
            elif path == "/budget":
                k = ledger.currency(b["currency"])
                plans = regional.profile(name).setdefault("budgets", {})
                if b.get("clear") is True:
                    plans.pop(k, None)
                else:
                    plans[k] = schedule.budget(b)
                self.e.save()
            elif path == "/config":
                pref = ledger.currency(
                    b.pop("currency", self.users[name].get("currency", "HKD"))
                )
                model.preferences(b)
                self.users[name]["currency"] = pref
                regional.update(b, name)
            elif path == "/sync":
                if not self.users[name]["admin"]:
                    raise Forbidden("仅管理员可以立即同步")
            elif path != "/api":
                raise ValueError("未知请求")
        if (
            path == "/sync"
            and time.monotonic() - regional.last_attempt >= min(regional.wait, 60)
            and regional.wait <= 1800
        ):
            regional.sync()
        with self.e.mu:
            response = self.view(self.identify(token), market, token)
            response["limits"] = self.limits(token)
            return response
