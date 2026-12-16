import random
import unittest

import intelligence
import model
import rolling
import ultra


class JointTests(unittest.TestCase):
    def test_weights(self):
        runs={60:[dict(scores={k:dict(n=n) for k in intelligence.MODES}) for n in (0,1,2,3)]}
        self.assertEqual(intelligence.joint_sums(runs)[60,"auto"],[0,0,2,5,9])

    def test_pairing(self):
        trials=[dict(id=str(i),n=0,joint=1,special=False,jointSpecial=True) for i in range(7)]
        r=ultra.paired(trials,{"0"})
        self.assertEqual((r["size"],r["won"],r["lost"],r["p"]),(6,6,0,0.03125))
        self.assertEqual(r["candidate"]["special"],6)
        self.assertEqual(ultra.paired([dict(id="x")],set()),dict(size=0))

    def test_no_retrofit(self):
        row=dict(id="26/001",day="2026-01-01",balls=list(range(1,8)))
        pro=dict(numbers=row["balls"])
        r=dict(status="done",targetDay=row["day"],pro=pro)
        data=dict(rows=[row],records={row["id"]:r},integrity=dict(held=[]))
        self.assertEqual(ultra.assessments(data)["prospective"]["size"],0)
        pro["challenger"]=dict(numbers=row["balls"],version=intelligence.JOINT_VERSION)
        self.assertEqual(ultra.assessments(data)["prospective"]["size"],1)
        r["status"]="invalid"
        self.assertEqual(ultra.assessments(data)["prospective"]["size"],0)

    def test_replay(self):
        rng=random.Random(431)
        rows=[dict(id=str(i),balls=rng.sample(range(1,50),7)) for i in range(365)]
        config=dict(model.DEFAULT,exclude=[1,15])
        trials=rolling.run(rows,config)["trials"]
        for i in [-60,-1]:
            challenger=intelligence.prediction(rows[:i],rows[i],config)["challenger"]
            nums=challenger["numbers"]
            self.assertEqual(len(set(nums)),7)
            self.assertFalse(set(nums)&{1,15})
            score=model.score(nums,rows[i])
            self.assertEqual((trials[i]["joint"],trials[i]["jointSpecial"]),(score["n"],score["special"]))
        rows[-1]["balls"]=[1,2,3,4,5,6,7]
        self.assertEqual(challenger,intelligence.prediction(rows[:-1],rows[-1],config)["challenger"])
