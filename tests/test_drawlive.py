import json
import threading
import unittest
from datetime import datetime,timedelta
from types import SimpleNamespace
from unittest.mock import Mock,patch
from urllib.error import HTTPError

import drawlive as live

NOW = datetime.fromisoformat("2026-12-16T21:32:45+08:00")
START = live.window(NOW)
ID = "26/350"
RAW = dict(expect="2026350",type="8",openTime="2026-12-16 21:32:32",openCode="15,39,37,07,23,20,17")
FLASH = live.parse(json.dumps([RAW]),NOW,START)
BALLS = FLASH["balls"]
ROW = dict(id=ID,day="2026-12-16",market="MO",sources=["macau"],balls=BALLS)
PICK = dict(targetDay=ROW["day"],close="2026-12-16T21:15:00+08:00",time="2026-12-16T10:00:00+08:00")
SYS = dict(PICK,status="locked",pro=dict(numbers=BALLS))
ME = dict(PICK,issue=ID,numbers=[1,2,3,4,5,6,17],amount=1000,currency="HKD")
BOOK = dict(predictions={ID:[dict(ME,numbers=BALLS),ME]})
DATA = dict(records={ID:SYS},rows=[],flashes={ID:FLASH})


class FastResult(unittest.TestCase):
    def test_reference(self):
        self.assertEqual(BALLS,[7,15,20,23,37,39,17])
        self.assertEqual(live.window(NOW+timedelta(hours=3)),START)
        self.assertEqual(live.window(NOW+timedelta(hours=10)),START+timedelta(days=1))

    def test_reject(self):
        for change in [dict(type="7"),dict(expect="2026349"),dict(openTime="2026-12-16 21:32:50"),
                       dict(openCode="15,39,37,07,23,20,20"),dict(openCode="15,39,37,07,23,20, 17")]:
            with self.assertRaises(ValueError):
                live.parse(json.dumps([dict(RAW,**change)]),NOW,START)

    @patch("source.now",return_value=NOW)
    @patch("source.read_url")
    def test_poll(self,read,clock):
        e=SimpleNamespace(mu=threading.Lock(),d={},save=Mock(),log=Mock())
        clock.return_value=START-timedelta(seconds=7)
        self.assertEqual(live.poll(e),7)
        read.assert_not_called()
        clock.return_value=NOW
        read.side_effect=[json.dumps([dict(RAW,openTime="2026-12-15 21:32:32")]),
                          HTTPError("",429,"",{},None),json.dumps([RAW])]
        self.assertEqual(live.poll(e),15)
        self.assertEqual(live.poll(e),3600)
        self.assertNotIn("flashes",e.d)
        live.poll(e)
        live.poll(e)
        self.assertEqual(read.call_count,3)
        self.assertEqual(e.d["flashes"][ID],FLASH)

    def test_trial(self):
        r=live.compare(DATA,BOOK)[ID]
        self.assertTrue(r["provisional"])
        self.assertFalse(r["paired"])
        self.assertEqual((r["system"]["n"],r["person"]["n"]),(6,0))
        self.assertTrue(r["person"]["special"])
        self.assertNotIn("person",live.compare(DATA,{})[ID])
        self.assertNotIn("person",live.compare(DATA,dict(predictions={ID:[dict(ME,time=ME["close"])]}))[ID])

    def test_missing_auto(self):
        data=dict(DATA, records={ID:dict(SYS,pro=None)})
        self.assertNotIn("system",live.compare(data,BOOK)[ID])

    def test_archive(self):
        r=live.compare(dict(DATA,rows=[ROW]),BOOK)[ID]
        self.assertTrue(r["paired"])
        self.assertNotIn("net",r["person"])
        mismatch=dict(ROW,balls=ME["numbers"])
        self.assertTrue(live.compare(dict(DATA,rows=[mismatch]),BOOK)[ID]["blocked"])

    def test_finance(self):
        draw=dict(ROW,market="HK",sources=["archive","history"],dividends={"1":200})
        data=dict(DATA,rows=[draw],flashes={})
        r=live.compare(data,BOOK)[ID]
        self.assertEqual((r["system"]["net"],r["person"]["net"]),(19000,-1000))
        ticket=dict(issue=ID,nums=BALLS[:6],total=1000,currency="CNY",
                    posting=dict(day=ROW["day"],balls=BALLS,version=2),receipt=dict(amount=2500,version=1))
        book=dict(BOOK,tickets={"k":ticket})
        self.assertIsNone(live.compare(data,book)[ID]["system"]["actual"]["CNY"]["net"])
        ticket["receipt"]["version"]=2
        self.assertEqual(live.compare(data,book)[ID]["system"]["actual"]["CNY"]["net"],"1500")
