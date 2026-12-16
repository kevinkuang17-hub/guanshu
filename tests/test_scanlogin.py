import tempfile
import unittest
from unittest.mock import patch

from accounts import Accounts, Denied, Forbidden, Slow, digest
from engine import Engine


class Scan(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.a = Accounts(Engine(folder.name))
        self.a.users["private"] = dict(enabled=True, admin=True, hours=1, idle=10)
        self.phone = self.a.session("private")
        self.scan = "GS1-" + "A" * 48
        with patch("scanlogin.secrets.token_hex", return_value="A"*48):
            self.request = self.call("start")
        self.poll = self.request["poll"]

    def call(self, path, token="", **body):
        return self.a.route("/qr/"+path, body, token, agent="Windows Chrome/123")

    def confirm(self):
        info = self.call("scan", self.phone, scan=self.scan)
        self.assertEqual(info["mark"], self.request["mark"])
        self.assertEqual(info["device"], "Windows · Chrome")
        self.assertEqual(self.call("poll", poll=self.poll), {"state":"scanned"})
        self.call("approve", self.phone, scan=self.scan, mark=info["mark"])

    def test_single_use(self):
        self.assertNotIn("token", self.request)
        self.assertEqual(self.call("poll", poll=self.scan)["state"],"expired")
        self.confirm()
        result = self.call("poll", poll=self.poll)
        self.assertEqual(result["minutes"], 10)
        child = result["token"]
        self.assertNotEqual(child, self.phone)
        self.assertEqual(self.a.identify(child), "private")
        self.assertLessEqual(self.a.sessions[digest(child)]["until"], self.a.sessions[digest(self.phone)]["until"])
        self.assertEqual(self.call("poll", poll=self.poll)["state"],"expired")
        with self.assertRaises(Forbidden):
            self.call("scan", child, scan=self.scan)

    def test_auth_and_rejection(self):
        with self.assertRaises(Denied):
            self.call("scan", scan=self.scan)
        with self.assertRaises(Forbidden):
            self.call("approve", self.phone, scan=self.scan, mark=self.request["mark"])
        self.call("scan", self.phone, scan=self.scan)
        with self.assertRaises(Forbidden):
            self.call("approve", self.a.session("private"), scan=self.scan, mark=self.request["mark"])
        with self.assertRaises(ValueError):
            self.call("approve", self.phone, scan=self.scan, mark="wrong")
        self.call("deny", self.phone, scan=self.scan)
        self.assertEqual(self.call("poll",poll=self.poll), {"state":"denied"})

    def test_session_revoked_before_poll(self):
        self.confirm()
        self.a.revoke("private")
        self.assertEqual(self.call("poll",poll=self.poll), {"state":"expired"})

    def test_expiry_and_cancel(self):
        new = self.call("start")
        self.call("cancel",poll=new["poll"])
        self.assertEqual(self.call("poll",poll=new["poll"]), {"state":"expired"})
        self.confirm()
        deadline = self.a.scan_login.requests[digest(self.poll)]["deadline"]
        with patch("time.monotonic",return_value=deadline):
            self.assertEqual(self.call("poll",poll=self.poll), {"state":"expired"})

    def test_rate(self):
        for _ in range(29):
            self.call("start")
        with self.assertRaises(Slow):
            self.call("start")
