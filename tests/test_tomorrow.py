from datetime import datetime,timedelta
import random
import unittest
import model,source,tomorrow,schedule


class Tomorrow(unittest.TestCase):
    def setUp(self):
        rng=random.Random(7)
        self.now=datetime(2026,12,31,8,tzinfo=source.HK)
        self.rows=[]
        for offset in range(-152,2):
            stamp=self.now+timedelta(days=offset)
            self.rows.append(dict(id=stamp.strftime("%y/%j"),day=stamp.date().isoformat(),market="MO",
                                  balls=rng.sample(range(1,50),7)))
        self.pf=dict(config=dict(model.DEFAULT,exclude=[1,8]))
        self.n=dict(inferred=True,day="2026-12-31",id="26/365")
        self.d=dict(rows=self.rows[:-2],upcoming=self.n,issue=self.n,
                    last=self.now.isoformat(),integrity={"held":[]})

    def test_two_versions_and_date_change(self):
        tomorrow.prepare(self.pf,self.d,self.now)
        group=self.pf["tomorrow"]["27/001"]
        saved=group[0]["numbers"][:]
        self.pf["config"]=dict(model.DEFAULT,window=100)
        tomorrow.prepare(self.pf,self.d,self.now)
        self.assertEqual(len(group),1)
        n=dict(inferred=True,day="2027-01-01",id="27/001")
        self.d.update(rows=self.rows[:-1],upcoming=n,issue=n)
        tomorrow.prepare(self.pf,self.d,self.now)
        self.assertEqual([x["gap"] for x in group],[1,0])
        self.assertEqual(group[0]["numbers"],saved)
        self.assertEqual(group[0]["config"],group[1]["config"])
        for v in group:
            self.assertFalse(set(v["numbers"])&{1,8})
            self.assertEqual(len(set(v["numbers"])),7)
        self.d["rows"]=self.rows
        v=tomorrow.view(self.pf,self.d,self.now+timedelta(days=2))
        self.assertEqual([s["size"] for s in v["scored"]],[1,1])
        self.d["integrity"]["held"]=["27/001"]
        self.assertFalse(tomorrow.view(self.pf,self.d,self.now)["history"])

    def test_replay_without_leakage(self):
        for gap in (0,1):
            rows=self.rows
            c=self.pf["config"]
            trial=model.run(rows,None,c,limit=60,gap=gap)["back"]
            for i in (-60,-27,-1):
                predicted=model.run(rows[:i-gap],rows[i],c,limit=1,gap=gap)["next"]
                self.assertEqual(predicted["picks"],trial[i]["picks"])
                self.assertEqual(predicted["weight"],trial[i]["weight"])
        rows2=rows[:-2]+[dict(rows[-2],balls=list(range(1,8))),rows[-1]]
        altered=model.run(rows2,None,c,limit=60,gap=1)["back"][-1]
        self.assertEqual(altered["weight"],trial[-1]["weight"])
        self.assertEqual(altered["picks"],trial[-1]["picks"])

    def test_reject(self):
        for overrides in ({"paused":True},{"error":"down"},{"last":None},{"upcoming":None},
                          {"flashes":{"26/365":{}}},{"rows":self.rows[:-3]}):
            tomorrow.prepare(self.pf,dict(self.d,**overrides),self.now)
            self.assertNotIn("tomorrow",self.pf)

    def test_observer(self):
        rng=random.Random(782)
        past=[dict(id=str(i),balls=rng.sample(range(1,50),7)) for i in range(100)]
        self.d["rows"]=past+self.rows[:-2]
        tomorrow.prepare(self.pf,self.d,self.now)
        v=self.pf["tomorrow"]["27/001"][0]
        self.assertEqual(len(set(v["observer"])),7)
        self.assertFalse(set(v["observer"]) & {1,8})
        c=dict(self.pf["config"],window=v["observerWindow"])
        hist=model.run(past+self.rows,None,c,limit=1,gap=1)["back"][-1]
        self.assertEqual(v["observer"],hist["picks"][v["observerMode"]])

    def test_midnight(self):
        now=self.now.replace(hour=23,minute=59,second=55)
        self.assertEqual(schedule.delay(now,1800),5)

    def test_current_issue_locked_and_correction(self):
        self.pf["records"]={"26/365":{"status":"locked"}}
        tomorrow.prepare(self.pf,self.d,self.now)
        self.d["rows"]=self.rows
        saved=self.pf["tomorrow"]["27/001"][0]
        self.rows[-1]["balls"]=saved["numbers"]
        later=self.now+timedelta(days=2)
        self.assertEqual(tomorrow.view(self.pf,self.d,later)["scored"][1]["hits"],6)
        self.rows[-1]["balls"]=[n for n in range(1,50) if n not in saved["numbers"]][:7]
        self.assertEqual(tomorrow.view(self.pf,self.d,later)["scored"][1]["hits"],0)

    def test_hk(self):
        n=dict(day="2027-01-01",id="27/001",close="2027-01-01T21:15:00+08:00")
        self.assertEqual(tomorrow.target(n,self.now)["gap"],0)
        self.assertIsNone(tomorrow.target(n,self.now-timedelta(days=1)))
        self.assertIsNone(tomorrow.target(n,self.now+timedelta(days=1)))
