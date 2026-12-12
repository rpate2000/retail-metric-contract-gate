import unittest
from build import MODES,QUERY,evaluate,generate,rollup,setup

class ContractTests(unittest.TestCase):
    def setUp(self):
        self.db=setup()
        self.addCleanup(self.db.close)
        self.db.executemany("INSERT INTO orders VALUES(?,?,?,?,?,?,?)", [
            (1,1,0,"active","pickup",100,120), (2,1,0,"active","pickup",100,120),
            (3,1,0,"cancelled","pickup",100,120), (4,1,0,"active","ship",100,120),
            (5,1,0,"active","pickup",100,120), (6,1,0,"active","pickup",100,120),
            (7,1,0,"active","pickup",100,120)])
        self.db.executemany("INSERT INTO signals VALUES(?,?,?,?)", [
            (1,30,31,"ACK"), (1,90,90,"HANDOVER"),(1,90,91,"HANDOVER"),
            (2,80,121,"HANDOVER"),(3,88,110,"HANDOVER"),(4,92,115,"HANDOVER"),
            (5,100,120,"HANDOVER"),(6,101,120,"HANDOVER"),(6,99,126,"HANDOVER"),
            (7,90,105,"ACK")])
        self.rows=list(self.db.execute(QUERY))
    def value(self, i, mode="approved"): return evaluate(self.rows[i-1],mode)
    def test_join_grain(self):
        self.assertEqual(len(self.rows),7)
        self.assertEqual(self.value(1),(1,1))
        self.assertEqual(self.value(1,"eventjoin"),(3,3))
    def test_late_arrival(self):
        self.assertEqual(self.value(2),(0,1))
        self.assertEqual(self.value(2,"livefeed"),(1,1))
    def test_exclusions(self):
        self.assertEqual([self.value(3),self.value(4)],[(0,0),(0,0)])
        self.assertEqual([self.value(3,"scope"),self.value(4,"scope")],[(1,1),(1,1)])
    def test_both_clock_boundaries_are_inclusive(self): self.assertEqual(self.value(5),(1,1))
    def test_observed_but_late_and_later_observed_correction(self):
        self.assertEqual(self.value(6),(0,1))
        self.assertEqual(self.value(6,"livefeed"),(1,1))
    def test_ack_is_not_delivery(self): self.assertEqual(self.value(7),(0,1))
    def test_combined_policy_recomputes_at_order_grain(self):
        self.assertEqual(self.value(1,"candidate"),(3,3))
        self.assertEqual(self.value(2,"candidate"),(1,1))
        self.assertEqual(self.value(3,"candidate"),(1,1))
    def test_aggregate_audited_counts(self):
        d=rollup(self.db)
        self.assertEqual(d["modes"]["approved"][0][0],[2,5])
        self.assertEqual(d["modes"]["candidate"][0][0],[8,9])
        self.assertEqual(set(d["modes"]),set(MODES))
    def test_seeded_generator_reproducible(self):
        a,b=setup(),setup()
        self.addCleanup(a.close);self.addCleanup(b.close)
        generate(a,1000,23);generate(b,1000,23)
        self.assertEqual(rollup(a),rollup(b))
        self.assertEqual(rollup(a)["sources"]["OMS orders"],1000)

if __name__=="__main__": unittest.main()
