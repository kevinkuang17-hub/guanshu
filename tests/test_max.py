import json
import threading
import unittest
from datetime import date, timedelta
from types import SimpleNamespace
from unittest.mock import Mock, patch
from urllib.error import HTTPError

import maxcheck
import source

TODAY = date(2025,1,2)
BASE = dict(id="25/001", day="2025-01-01", balls=list(range(1,8)), dividends={"1":100})
MT = dict(drawNo=BASE["id"], drawDate=BASE["day"], numbers=list(range(6,0,-1)),
          specialNumber=7, prizes=[dict(tier=1,unitPrizeHkd=100)])
TEXT = json.dumps(dict(draws=[MT]))


class Verification(unittest.TestCase):
    def test_order_and_prize(self):
        result = maxcheck.compare("mt", TEXT, [BASE], TODAY)
        self.assertEqual((result["matches"], result["payouts"], result["conflicts"]), (1,1,0))
        result = maxcheck.compare("mt", TEXT, [dict(BASE, dividends={"1":101})], TODAY)
        self.assertEqual(result["examples"][0]["reason"],"第1奖派彩")
        self.assertEqual(result["matches"],1)

    def test_special(self):
        result = maxcheck.compare("mt", TEXT, [dict(BASE, balls=[1,2,3,4,5,7,6])], TODAY)
        self.assertEqual(result["matches"],0)
        self.assertIn("特别号",result["examples"][0]["reason"])

    def test_macau(self):
        csv = "expect,openTime,n1,n2,n3,n4,n5,n6,special\n2025001,2025-01-02 21:32:00,1,2,3,4,5,6,7"
        result = maxcheck.compare("onewan", csv, [BASE], TODAY)
        self.assertEqual(result["examples"][0]["reason"],"日期")
        self.assertEqual(BASE["day"],"2025-01-01")

    def test_invalid(self):
        for draws in ([MT,MT],[dict(MT,specialNumber=1)],[dict(MT,drawDate="2025-01-03")],[]):
            with self.assertRaises(ValueError):
                maxcheck.compare("mt",json.dumps(dict(draws=draws)),[BASE],TODAY)

    def test_recovery(self):
        e = SimpleNamespace(mu=threading.Lock(),d={"rows":[BASE]},save=Mock())
        start = source.now()
        with patch("source.read_url",side_effect=[TEXT,TimeoutError(),TEXT]) as reader, patch("source.now") as clock:
            clock.return_value = start
            maxcheck.refresh(e,"mt")
            maxcheck.refresh(e,"mt")
            self.assertEqual(reader.call_count,1)
            self.assertTrue(maxcheck.summary(e.d)["mt"]["current"])
            clock.return_value = start + timedelta(hours=8)
            self.assertFalse(maxcheck.summary(e.d)["mt"]["current"])
            maxcheck.refresh(e,"mt")
            report = maxcheck.summary(e.d)["mt"]
            self.assertFalse(report["current"])
            self.assertEqual(report["matches"],1)
            clock.return_value += timedelta(minutes=31)
            maxcheck.refresh(e,"mt")
            self.assertTrue(maxcheck.summary(e.d)["mt"]["current"])

    def test_mirror(self):
        for key,code in (("archive",429),("current",503),("history",403)):
            with patch("source.read_url",side_effect=HTTPError("",code,"",{},None)) as reader:
                with self.assertRaises(HTTPError):
                    source.fetch(key)
                reader.assert_called_once()
        with patch("source.read_url",side_effect=[HTTPError("",503,"",{},None),"csv"]):
            self.assertIn("cdn.jsdelivr.net",source.fetch("archive").url)

    def test_paired(self):
        done = dict(status="done",config=dict(mode="a"),scores={"a":{"n":2}},
                    advancedScore=dict(n=1,special=True),advancedControl=dict(n=0))
        records = {i:dict(done,id="25/%03d"%i) for i in range(1,62)}
        records[62] = dict(done,id="25/062",status="waiting")
        result = maxcheck.live(records)
        self.assertEqual((result["first"],result["size"],result["hits"],result["selected"]),("25/002",60,60,120))
        self.assertEqual(result["distribution"][1],60)
