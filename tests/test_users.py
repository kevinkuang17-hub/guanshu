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
