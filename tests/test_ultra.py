import json
import unittest
from datetime import datetime, timedelta
from types import SimpleNamespace
from threading import Lock
from unittest.mock import Mock, patch

import drawlive
import maxcheck
import ultra

NOW = datetime.fromisoformat("2026-12-16T21:34:00+08:00")
RAW = dict(expect="2026350",type="8",openTime="2026-12-16 21:32:32",openCode="15,39,37,07,23,20,17")
DOC = json.dumps(dict(result=True,code=200,data=[RAW]))
START = drawlive.window(NOW)
FLASH = drawlive.annual(DOC,NOW,START)
ID = FLASH["id"]
ROW = dict(id=ID,day=FLASH["day"],balls=FLASH["balls"],sources=["macau"],market="MO",firstSeen=NOW.isoformat())


class Ultra(unittest.TestCase):
    def test_timings(self):
        q=ultra.dashboard(dict(rows=[ROW],flashes={ID:FLASH}))
        self.assertEqual((q["p50"],q["p95"],q["within60"]),(88,88,0))
        self.assertEqual(q["samples"][0]["status"],"match")
        self.assertIsNone(ultra.latency(NOW.isoformat(),START.isoformat()))

    def test_no_data(self):
        self.assertIsNone(ultra.dashboard(dict(rows=[]))["p95"])

    def test_annual_duplicate(self):
        with self.assertRaises(ValueError):
            drawlive.annual(json.dumps(dict(result=True,code=200,data=[RAW,RAW])),NOW,START)

    def test_fallback(self):
        engine=SimpleNamespace(mu=Lock(),d={},save=Mock(),log=Mock())
        with patch("source.now",return_value=NOW),patch("source.read_url",side_effect=[TimeoutError(),DOC]):
            drawlive.poll(engine)
        self.assertEqual(engine.d["flashes"][ID]["via"],"annual")

    def test_expired_report(self):
        data=dict(rows=[ROW],records={},flashes={ID:FLASH},maxChecks={"x":dict(current=False,conflictIds=[ID])})
        self.assertTrue(drawlive.compare(data,{})[ID]["blocked"])

    def test_absent_issue(self):
        csv="expect,openTime,n1,n2,n3,n4,n5,n6,special\n2026350,2026-12-16 21:32:32,15,39,37,07,23,20,17"
        report=maxcheck.compare("onewan",csv,[dict(ROW,id="26/349"),ROW],NOW.date(),["26/349",ID])
        self.assertEqual(report["conflictIds"],["26/349"])

    def test_tickets(self):
        row=dict(issue=ID,currency="HKD",posting=dict(version=2,due=100),receipt=dict(version=1,amount=90))
        rows=[row,dict(row,receipt=dict(version=2,amount=85)),dict(row,issue="26/349")]
        ultra.audit(rows,{"26/349"})
        self.assertIn("hold",rows[0])
        self.assertEqual(rows[1]["difference"],-15)
        self.assertEqual(rows[2]["hold"],"来源冲突")
