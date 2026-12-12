#!/usr/bin/env python3
"""Deterministic OMS/POS fixture generator and point-in-time KPI comparator."""
import argparse
import json
import random
import sqlite3
from collections import Counter
from pathlib import Path

HOURS = 60
MODES = {
    "approved": "Approved metric",
    "eventjoin": "Join to every POS event",
    "livefeed": "Use the latest evidence",
    "scope": "Include cancelled and ship orders",
    "candidate": "Release candidate: all three changes",
}
SCHEMA = """
CREATE TABLE orders(id INTEGER PRIMARY KEY, store INTEGER NOT NULL, week INTEGER NOT NULL,
    status TEXT NOT NULL, channel TEXT NOT NULL, due INTEGER NOT NULL, cut INTEGER NOT NULL);
CREATE TABLE signals(id INTEGER NOT NULL, ts INTEGER NOT NULL, seen INTEGER NOT NULL,
    kind TEXT NOT NULL, FOREIGN KEY(id) REFERENCES orders(id));
CREATE INDEX signal_order ON signals(id,kind,seen,ts);
"""
# Observed timestamp determines what could have been known. The store-clock
# event timestamp determines SLA compliance. They are never interchangeable.
QUERY = """
WITH per_order AS (
 SELECT o.id,o.store,o.week,o.status,o.channel,o.due,o.cut,
        MIN(CASE WHEN s.kind='HANDOVER' AND s.seen<=o.cut THEN s.ts END) AS frozen,
        MIN(CASE WHEN s.kind='HANDOVER' THEN s.ts END) AS latest,
        MAX(1,COUNT(CASE WHEN s.seen<=o.cut THEN 1 END)) AS join_n
 FROM orders o LEFT JOIN signals s USING(id)
 GROUP BY o.id
)
SELECT * FROM per_order ORDER BY id;
"""

def setup():
    con = sqlite3.connect(":memory:")
    con.executescript(SCHEMA)
    return con

def generate(con, count=160000, seed=42718):
    rng = random.Random(seed)
    orders, signals = [], []
    for i in range(1, count + 1):
        week = (i - 1) % 16
        store = rng.randrange(1, 121)
        region = (store - 1) // 30
        order_at = week * 10080 + rng.randrange(7200)
        due = order_at + 36 * HOURS
        cut = (week + 1) * 10080 + 12 * HOURS
        channel = rng.choices(("pickup", "ship"), (87 - region * 3, 13 + region * 3))[0]
        status = "cancelled" if rng.random() < 0.025 + 0.012 * region else "active"
        orders.append((i, store, week, status, channel, due, cut))
        signals.append((i, order_at+3, order_at+6, "ACK"))
        if status == "active" and rng.random() > 0.025:
            long = rng.random() < (.12 + .025 * region + .04 * (week >= 12))
            ts = due + (rng.randrange(1, 720) if long else -rng.randrange(0, 1200))
            late_feed = rng.random() < (0.024 + 0.017 * region + .02 * (week >= 12))
            seen = cut + rng.randrange(1, 1440) if late_feed else ts + rng.randrange(1, 30)
            signals.append((i, ts, seen, "HANDOVER"))
            if rng.random() < (0.16 if long else .34): # replay correlation also weights results
                signals.append((i, ts, seen+1, "HANDOVER"))
        if i % 4000 == 0 or i == count:
            con.executemany("INSERT INTO orders VALUES(?,?,?,?,?,?,?)", orders)
            con.executemany("INSERT INTO signals VALUES(?,?,?,?)", signals)
            orders.clear()
            signals.clear()
    con.commit()

def evaluate(row, mode):
    _, _, _, status, channel, due, _, frozen, latest, join_n = row
    if mode not in ("scope", "candidate") and (status != "active" or channel != "pickup"):
        return 0, 0
    ts = latest if mode in ("livefeed", "candidate") else frozen
    weight = join_n if mode in ("eventjoin", "candidate") else 1
    return weight if ts is not None and ts <= due else 0, weight

def rollup(con):
    totals = {(m, r, w): [0, 0] for m in MODES for r in range(4) for w in range(16)}
    evidence = {m: {} for m in MODES if m != "approved"}
    groups = Counter()
    store_totals = {(m,s):[0,0] for m in MODES for s in range(1,121)}
    for row in con.execute(QUERY):
        id_, store, week, status, channel, due, cut, frozen, latest, join_n = row
        r = (store - 1) // 30
        gold = evaluate(row,"approved")
        for mode in MODES:
            n, d = evaluate(row, mode)
            acc = totals[mode,r,week]
            acc[0] += n
            acc[1] += d
            st = store_totals[mode,store]
            st[0] += n
            st[1] += d
            if (n,d) != gold:
                groups[mode] += 1
                if str(r) not in evidence[mode]:
                    evidence[mode][str(r)] = [f"ORD-{id_:06}", f"STORE-{store:03}", week+1,
                        status,channel,due,cut,frozen,latest,join_n,list(gold),[n,d]]
    return {
        "sources": dict(con.execute("SELECT 'OMS orders',COUNT(*) FROM orders UNION ALL SELECT 'POS signals',COUNT(*) FROM signals")),
        "modes": {m: [[[ *totals[m,r,w]] for w in range(16)] for r in range(4)] for m in MODES},
        "changed": groups,
        "evidence": evidence,
        "storeDeltas": {m: [round(100*(store_totals[m,s][0]/max(store_totals[m,s][1],1) -
               store_totals["approved",s][0]/max(store_totals["approved",s][1],1)), 3)
               for s in range(1,121)] for m in MODES}
    }

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--orders",type=int,default=160000)
    parser.add_argument("--seed",type=int,default=42718)
    parser.add_argument("--output",type=Path,default=Path("snapshot.js"))
    args = parser.parse_args()
    if args.orders < 1: parser.error("--orders must be positive")
    con = setup()
    generate(con,args.orders,args.seed)
    out = rollup(con)
    args.output.write_text("window.RELEASE = "+json.dumps(out,separators=(",",":"))+";\n")
    print(out["sources"],out["changed"])
    for m, rs in out["modes"].items():
        n=sum(a for r in rs for a,b in r); d=sum(b for r in rs for a,b in r)
        print(f"{m:<12} {n:>8,}/{d:,} {100*n/d if d else 0:.2f}%")

if __name__ == "__main__":
    main()
