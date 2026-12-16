import random
from threading import Lock
from types import SimpleNamespace
import unittest

import intelligence
import longrun
import model
import rolling


def sample(n):
    rng=random.Random(463)
    return [dict(id=str(i),day="day"+str(i),balls=rng.sample(range(1,50),7)) for i in range(n)]


class LongRun(unittest.TestCase):
    def test_boundaries(self):
        rows=sample(617)
        engine=SimpleNamespace(d={"rows":rows},mu=Lock())
        self.assertIsNone(longrun.current(engine))
        longrun.refresh(engine)
        r=longrun.current(engine)
        self.assertEqual(r["full"]["size"],313)
        v=r["validation"]
        self.assertEqual(v["train"]["size"]+v["test"]["size"],313)
        self.assertLess(int(v["train"]["last"]),int(v["test"]["first"]))
        self.assertEqual(v["train"][v["key"]]["one"],max(v["train"][k]["one"] for k in ("current","joint","freq","decay")))
        self.assertEqual([x["size"] for x in r["blocks"]],[300,13])
        self.assertEqual(r["full"]["current"]["total"],sum(x["current"]["total"] for x in r["blocks"]))
        older=rolling.run(rows,model.DEFAULT)["trials"][-13:]
        self.assertEqual(r["blocks"][-1]["joint"]["total"],sum(x["joint"] for x in older))
        engine.d["checks"]={"a":{"conflictIds":["605"]}}
        self.assertIsNone(longrun.current(engine))
        longrun.refresh(engine)
        r=longrun.current(engine)
        self.assertEqual((r["full"]["size"],r["clean"]["size"],r["touched"]),(312,301,11))

    def test_prospective(self):
        rows=sample(365)
        report=rolling.run(rows,model.DEFAULT)
        for i in (-60,-1):
            pro=intelligence.prediction(rows[:i],rows[i],model.DEFAULT)
            obs=pro["observer"]
            self.assertEqual(model.score(obs["numbers"],rows[i])["n"],report["trials"][i]["decay60"])
        data=dict(records={},rows=rows,integrity=dict(held=[]))
        self.assertEqual(longrun.personal(data)["observer"]["size"],0)
        r=rows[-1]
        data["records"][r["id"]]=dict(status="done",targetDay=r["day"],pro=pro)
        result=longrun.personal(data)
        self.assertEqual(result["observer"]["size"],1)
        self.assertEqual(len(result["last"][0]["missed"])+len(result["last"][0]["hits"]),6)
        data["integrity"]["held"]=[r["id"]]
        self.assertEqual(longrun.personal(data)["size"],0)

    def test_drift(self):
        rows=sample(120)
        records={}
        for i,r in enumerate(rows):
            nums=r["balls"] if i<60 else [x for x in range(1,50) if x not in r["balls"]][:7]
            records[r["id"]]=dict(status="done",targetDay=r["day"],pro=dict(numbers=nums,version="2.0"))
        report=longrun.personal(dict(records=records,rows=rows,integrity=dict(held=[])))
        self.assertTrue(report["low"] and report["decline"])
        self.assertEqual(report["versions"],{"2.0":120})
        self.assertEqual(report["observer"]["size"],0)
