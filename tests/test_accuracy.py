import unittest
from datetime import datetime
from unittest.mock import patch
import ultra, source


class Accuracy(unittest.TestCase):
    def test_metric(self):
        trials=[dict(id=str(i),n=i,special=i==2) for i in range(7)]
        r=ultra.accuracy(trials,{"6"})
        self.assertEqual((r["size"],r["omitted"],r["one"],r["three"],r["hits"],r["special"]),(6,1,5,3,15,1))
        self.assertEqual(r["chance"],56.4)
        self.assertEqual(r["interval"],[43.65,96.99])
        self.assertEqual(ultra.accuracy(trials,{"0","1","2","3","4","5","6"})["size"],0)

    def test_recheck(self):
        row=dict(id="26/001",day="2026-01-01",balls=[1,2,3,4,5,6,7])
        rec=dict(status="done",targetDay=row["day"],pro=dict(numbers=row["balls"]),advancedScore={"n":0})
        data=dict(integrity={"held":[]},records={row["id"]:rec},rows=[row])
        self.assertEqual(ultra.assessments(data)["live"]["hits"],6)
        for state in ("missed","locked","invalid"):
            rec["status"]=state
            self.assertEqual(ultra.assessments(data)["live"]["size"],0)

    def test_interval(self):
        r=ultra.accuracy([dict(id=str(i),n=int(i<170),special=False) for i in range(300)],set())
        self.assertEqual(r["rate"],56.67)
        self.assertLess(r["interval"][0],r["chance"])
        self.assertLess(r["interval"][1],80)

    @patch("source.now",return_value=datetime.fromisoformat("2026-12-16T21:32:00+08:00"))
    def test_pause(self,clock):
        self.assertEqual(source.retry_after(None),3600)
        self.assertEqual(source.retry_after({"Retry-After":"bad"}),3600)
        self.assertEqual(source.retry_after({"Retry-After":" 4100 "}),4100)
        self.assertEqual(source.retry_after({"Retry-After":"Wed, 16 Dec 2026 15:32:00 GMT"}),7200)
