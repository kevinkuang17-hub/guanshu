"""Local accounts, password + TOTP, token lifecycle and access checks."""

import base64, hashlib, hmac, re, secrets, struct, time
from urllib.parse import quote
from datetime import datetime
import qrcode
import auditfeed
import source, model, ledger, schedule, json, intelligence, settlement
from engine import iso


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
    pass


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
        self.fail = {}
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
        self.fail = {k: v for k, v in self.fail.items() if v[1] > t}
        for k in list(self.invites):
            if self.invites[k]["until"] <= t:
                del self.invites[k]

    def throttle(self, k):
        self.prune()
        if self.fail.get(k, [0])[0] >= 5 or self.fail.get("*", [0])[0] >= 30:
            raise Slow("验证尝试过多，请在 5 分钟后重试")

    def reject(self, k):
        for name in {k, "*"}:
            self.fail[name] = (self.fail.get(name, [0])[0] + 1, time.time() + 300)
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

    def session(self, who):
        token = secrets.token_urlsafe(32)
        self.sessions[digest(token)] = dict(
            name=who,
            public=secrets.token_hex(5),
            created=time.time(),
            active=time.time(),
            until=time.time() + 12 * 3600,
        )
        self.fail.pop(who, None)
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
                and digest(b["proof"].strip()) == self.invites[name]["proof"]
            ):
                proof = digest(b["proof"].strip())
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
        counter = verify(p["secret"], b["code"], -1)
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
                u["readonly"] = self.invites[name].get("readonly", False)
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
        tick = verify(u["secret"], b["code"], u["counter"])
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
            op not in ("password", "logoutAll", "export", "endSession", "idle")
            and not u["admin"]
        ):
            raise Forbidden("仅管理员可管理账号")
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
        if op == "idle":
            if b.get("minutes") not in ("5", "15", "30"):
                raise ValueError("请选择 5、15 或 30 分钟")
            u["idle"] = int(b["minutes"])
            self.sessions[digest(token)]["active"] = time.time()
            self.prune()
            self.event(name, f"闲置自动退出调整为 {u['idle']} 分钟")
            self.e.save()
            return dict(minutes=u["idle"])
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
                if b.get("role", "member") not in ("member", "reader"):
                    raise ValueError("成员角色无效")
                code = secrets.token_urlsafe(18)
                self.invites[target] = dict(
                    proof=digest(code), until=time.time() + 86400, readonly=b.get("role") == "reader"
                )
                info["invite"] = code
            elif op == "cancel" and target in self.invites:
                del self.invites[target]
            elif (
                op in ("enable", "disable", "revoke", "reader", "member")
                and target in self.users
                and not self.users[target]["admin"]
            ):
                if op in ("reader", "member"):
                    self.users[target]["readonly"] = op == "reader"
                elif op != "revoke":
                    self.users[target]["enabled"] = op == "enable"
                self.revoke(target)
                self.event(
                    target,
                    {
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
        n = regional.d["upcoming"]
        data.update(
            me=dict(
                alias=u["alias"],
                name=name,
                admin=u["admin"],
                readonly=u.get("readonly", False),
                idle=u.get("idle", 15),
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
        if u["admin"]:
            data["members"] = [
                dict(name=k, readonly=v.get("readonly", False), enabled=v["enabled"], admin=v["admin"], last=v["last"])
                for k, v in self.users.items()
            ]
            data["invites"] = [
                dict(name=k, readonly=v.get("readonly", False), until=iso(datetime.fromtimestamp(v["until"], source.HK)))
                for k, v in self.invites.items()
            ]
        return data

    def route(self, path, b, token, active=False, market="HK", revision=""):
        if market not in ("HK", "MO"):
            raise ValueError("地区无效")
        regional = self.mo if market == "MO" else self.e
        with self.e.mu:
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
