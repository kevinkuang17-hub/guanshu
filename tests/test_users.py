import secrets
import tempfile
import time
import unittest
from unittest.mock import patch

from accounts import Accounts, Forbidden, otp
from engine import Engine


class UserIsolation(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.accounts = Accounts(Engine(tmp.name))
        self.now = int(time.time() // 30)
        self.password = secrets.token_hex(14)
        self.admin = self.activate("owner", self.accounts.boot, "owner")

    def activate(self, name, proof, mode="join"):
        body = dict(name=name, proof=proof, password=self.password, mode=mode)
        step = self.accounts.route("/enroll", body, "")
        code = otp(step["secret"], int(time.time() // 30))
        return self.accounts.route("/confirm", dict(handle=step["handle"], code=code), "")["token"]

    def manage(self, **args):
        self.now += 1
        code = otp(self.accounts.users["owner"]["secret"], self.now)
        with patch("time.time", return_value=self.now * 30):
            return self.accounts.route("/manage", dict(args, password=self.password, code=code), self.admin)

    def test_accounts(self):
        a = self.accounts
        proof = self.manage(op="invite", target="guest")["invite"]
        with self.assertRaises(ValueError):
            self.manage(op="invite", target="Guest")
        member = self.activate("guest", proof)
        with self.assertRaises(ValueError):
            self.activate("guest", proof)
        with self.assertRaises(Forbidden):
            a.route("/manage", dict(op="invite", target="another"), member)
        a.route("/currency", dict(currency="USD", name="owner"), member)
        for market, region in [("HK", a.e), ("MO", a.mo)]:
            private = a.book("guest", market)
            private["tickets"]["test"] = dict(id="test", issue="26/001", date="2026-01-01", created="2026-01-01")
            private["predictions"] = {"26/001": [dict(issue="26/001", numbers=[1,2,3,4,5,6,7])]}
            region.profile("guest")["budgets"] = {"USD": 200}
            guest = a.route("/api", dict(name="owner"), member, market=market)
            owner = a.route("/api", dict(name="guest"), self.admin, market=market)
            self.assertNotIn("members", guest)
            self.assertNotIn("invites", guest)
            self.assertEqual(guest["currency"], "USD")
            self.assertEqual(owner["currency"], "HKD")
            for field in ["ledger", "manual", "budgets"]:
                self.assertTrue(guest[field])
                self.assertFalse(owner[field])
            self.assertTrue(all(e["name"] == "guest" for e in guest["events"]))
        exported = self.manage(op="export", target="guest")["data"]
        for market in ("HK", "MO"):
            for field in ("tickets", "manual", "budgets"):
                self.assertFalse(exported[market][field])

    def test_temporary_and_authorization(self):
        from accounts import Denied
        limits = dict(role="member", permissions=["preferences"], minutes="10",
                      hours="2", guards=["shield", "watermark"])
        result = self.manage(op="invite", target="guest", delivery="temporary", **limits)
        password = result["temporary"]
        a = self.accounts
        self.assertNotIn(password, str(a.e.d))
        self.assertNotIn(password, str(a.view("owner")))
        with self.assertRaises(ValueError):
            a.begin(dict(mode="join", name="guest", proof=password, password=password))
        token = self.activate("guest", password)
        with self.assertRaises(ValueError):
            self.activate("guest", password)
        for market in ("HK", "MO"):
            for path in ("ticket", "receipt", "forecast", "budget", "ceiling"):
                with self.assertRaises(Forbidden):
                    a.route("/"+path, {}, token, market=market)
            data = a.route("/currency", dict(currency="CNY"), token, market=market)
            self.assertEqual(data["me"]["permissions"], ["preferences"])
            self.assertEqual(data["me"]["idle"], 10)
            self.assertEqual(data["me"]["hours"], 2)
        for op in ("export", "access"):
            with self.assertRaises(Forbidden):
                a.route("/manage", dict(op=op, target="owner"), token)
        def member_change(step, **kwargs):
            tick = a.users["guest"]["counter"] + step
            with patch("time.time", return_value=tick*30):
                code = otp(a.users["guest"]["secret"], tick)
                return a.route("/manage", dict(kwargs, password=self.password, code=code), token)
        with self.assertRaises(ValueError):
            member_change(1, op="idle", minutes="15", hours="2")
        with self.assertRaises(Forbidden):
            member_change(1, op="idle", minutes="5", hours="1", guards=[])
        member_change(1, op="privacy", personal=["alias","hidden","capture"])
        self.assertEqual(a.view("owner")["me"]["personal"], [])
        self.assertEqual(set(a.view("guest")["me"]["guards"]), {"shield","watermark"})
        limits.update(permissions=["budget"], role="reader")
        self.manage(op="access", target="guest", **limits)
        with self.assertRaises(Denied):
            a.route("/api", {}, token)
        self.assertFalse(a.view("guest")["me"]["permissions"])

    def test_durable_cooldown(self):
        from accounts import Slow
        a = self.accounts
        body = dict(name="owner", password="wrong", code="000000")
        start = time.time()
        for offset, duration in [(0,300),(301,600)]:
            with patch("time.time", return_value=start+offset):
                for _ in range(5):
                    with self.assertRaises(ValueError):
                        a.route("/login", body, "")
                a = Accounts(Engine(a.e.root))
                for endpoint, data in [("/login", body), ("/enroll",dict(body, mode="recover"))]:
                    with self.assertRaises(Slow) as err:
                        a.route(endpoint, data, "")
                    self.assertEqual(err.exception.seconds, duration)
                a.throttle("someone_else")

    def test_cross_account_rate_limit(self):
        from accounts import Slow
        a = self.accounts
        for i in range(30):
            with self.assertRaises(ValueError):
                a.begin(dict(name=f"user{i}", mode="join", proof="invalid", password=self.password))
        with self.assertRaises(Slow):
            a.throttle("different")
        with patch("time.time", return_value=time.time()+11):
            a.throttle("different")

    def test_shorter_session_lifetime(self):
        from accounts import Denied, digest
        self.manage(op="idle", minutes="10", hours="1")
        s = self.accounts.sessions[digest(self.admin)]
        self.assertEqual(s["until"], s["created"] + 3600)
        s["active"] = s["until"] - 5
        with patch("time.time", return_value=s["until"]):
            with self.assertRaises(Denied):
                self.accounts.route("/session", {}, self.admin, active=True)

    def test_rate_limit_response(self):
        import io
        import json
        from app import Application
        app = Application(self.accounts.e)
        body = json.dumps(dict(name="owner", password="wrong", code="123456")).encode()
        def request():
            headers = {}
            def respond(status, items):
                headers.update(items)
                headers["status"] = status
            result = app({"PATH_INFO":"/login", "REQUEST_METHOD":"POST", "HTTP_HOST":app.host,
                          "HTTP_ORIGIN":app.origin, "CONTENT_TYPE":"application/json",
                          "CONTENT_LENGTH":str(len(body)), "wsgi.input":io.BytesIO(body)}, respond)
            self.assertTrue(headers["status"].startswith("429"))
            self.assertIn("error", json.loads(result[0]))
            return int(headers["Retry-After"])

        with app.auth_slots, app.auth_slots:
            self.assertEqual(request(), 2)
        for _ in range(5):
            with self.assertRaises(ValueError):
                app.accounts.reject("owner")
        self.assertGreaterEqual(request(), 299)
