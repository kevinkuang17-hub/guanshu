"""Short-lived, single-use desktop sign-in requests. Called under the engine lock."""
from collections import deque
import hashlib
import secrets
import time

import qrcode


def device(ua):
    # Informational only. Never trust the browser name for authorization.
    browser = next((label for tag, label in (
        ("Edg/", "Edge"), ("Firefox/", "Firefox"), ("Chrome/", "Chrome"),
        ("CriOS/", "Chrome"), ("Safari/", "Safari")) if tag in ua), "浏览器")
    platform = next((p for p in ("Windows", "Android", "iPhone", "iPad", "Mac", "Linux")
                     if p in ua), "未知系统")
    return platform + " · " + browser


def key(value):
    if not isinstance(value, str) or not 1 <= len(value) <= 80:
        raise ValueError("登录请求无效")
    return hashlib.sha256(value.encode()).hexdigest()


class ScanLogin:
    def __init__(self):
        self.requests = {}
        self.starts = deque()

    def route(self, accounts, path, body, token, agent):
        from accounts import Forbidden, Slow, digest
        from engine import iso
        import source

        now = time.monotonic()
        for k in list(self.requests):
            if self.requests[k]["deadline"] <= now:
                del self.requests[k]
        if path == "/qr/start":
            if not accounts.users or token:
                raise Forbidden("请在未登录的设备上获取二维码")
            while self.starts and self.starts[0] <= now - 60:
                self.starts.popleft()
            if len(self.starts) >= 30 or len(self.requests) >= 48:
                raise Slow(15)
            self.starts.append(now)
            scan = "GS1-" + secrets.token_hex(24).upper()
            poll = secrets.token_urlsafe(32)
            mark = f"{secrets.randbelow(10000):04d}"
            qr = qrcode.QRCode(border=4, error_correction=qrcode.constants.ERROR_CORRECT_M)
            qr.add_data(scan, optimize=0)
            grid = ["".join("1" if c else "0" for c in line) for line in qr.get_matrix()]
            self.requests[key(poll)] = dict(scan=key(scan), deadline=now+90, mark=mark,
                                             device=device(agent), state="waiting")
            return dict(qr=grid, poll=poll, mark=mark, ttl=90)

        if path in ("/qr/poll", "/qr/cancel"):
            index = key(body.get("poll"))
            request = self.requests.get(index)
            if not request:
                return dict(state="expired")
            if path == "/qr/cancel" or request["state"] == "denied":
                del self.requests[index]
                return dict(state="denied")
            if request["state"] not in ("scanned", "approved"):
                return dict(state="waiting")
            accounts.prune()
            parent = accounts.sessions.get(request["parent"])
            if not parent or not accounts.users[parent["name"]]["enabled"]:
                del self.requests[index]
                return dict(state="expired")
            if request["state"] == "scanned":
                return dict(state="scanned")
            del self.requests[index]
            name = parent["name"]
            accounts.users[name]["last"] = iso(source.now())
            accounts.event(name, "扫码登录成功 · " + request["device"])
            accounts.e.save()
            # Do not reset password failure counters or extend the approving session.
            child = accounts.session(name, delegated=True)
            session = accounts.sessions[digest(child)]
            session["until"] = min(session["until"], parent["until"])
            return dict(state="ok", token=child, minutes=accounts.users[name].get("idle",15),
                        remaining=max(0, session["until"]-time.time()))

        if path not in ("/qr/scan", "/qr/approve", "/qr/deny"):
            raise ValueError("未知登录请求")
        name = accounts.identify(token)
        parent = digest(token)
        if accounts.sessions[parent].get("delegated"):
            raise Forbidden("请使用密码和验证器登录的设备扫码")
        scan = key(body.get("scan"))
        request = next((item for item in self.requests.values() if item["scan"] == scan), None)
        if not request or request["state"] in ("approved", "denied"):
            raise ValueError("二维码已失效，请在电脑上刷新")
        if path == "/qr/scan" and request["state"] == "waiting":
            request.update(parent=parent, state="scanned")
        if request.get("parent") != parent:
            raise Forbidden("仅首次扫码的设备可处理此请求")
        if path == "/qr/scan":
            return dict(device=request["device"], mark=request["mark"],
                        ttl=max(0, int(request["deadline"]-now)))
        if path == "/qr/approve":
            if body.get("mark") != request["mark"]:
                raise ValueError("核对码不匹配")
            request["state"] = "approved"
        else:
            request["state"] = "denied"
            accounts.event(name, "已拒绝扫码登录")
            accounts.e.save()
        return dict(state=request["state"])
