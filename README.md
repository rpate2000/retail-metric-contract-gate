# Retail Metric Contract Gate

**A pre-release UAT case study for a retail fulfillment KPI.** The release candidate makes pickup performance look better even though nothing in underlying store activity changed. This project shows where the numbers diverge and how to prevent the change from shipping.

[Open the interactive release review](https://rpate2000.github.io/retail-metric-contract-gate/)


## Technical skills demonstrated

| Skill | Working evidence |
| --- | --- |
| Business analysis, KPI design and UAT | [Metric contract](#metric-contract) and [nine regression tests](test_build.py) |
| SQL data governance and time cutoffs | [Order-grain analytics and synthetic generator](build.py) |
| Release evidence design | [Interactive release review](index.html) and [order evidence](app.js) |

## Executive finding

The approved point-in-time on-time pickup rate is **77.01%** (97,389 / 126,456 eligible orders). The proposed build returns **81.80%** (282,106 / 344,863 counted units), an apparent gain of **4.79 percentage points**. The proposed measure no longer counts the same population, atomic unit, or information available at the cutoff. **Block the release.**

| Build | Rate | Numerator | Denominator | What changed |
|---|---:|---:|---:|---|
| Approved | 77.01% | 97,389 | 126,456 | One eligible pickup order; evidence frozen at report cut |
| Event fan-out | 81.55% | 227,743 | 279,251 | Every observed POS row weights the order; replays are more common for faster pickups in this fixture |
| Latest evidence | 81.30% | 102,814 | 126,456 | Uses evidence that reached the system after the published cutoff |
| Widened scope | 73.61% | 117,784 | 160,000 | Cancelled and ship-to-home orders join the pickup denominator |
| Combined candidate | 81.80% | 282,106 | 344,863 | All three regressions at once, applied at order level |

The isolated gaps should **not** be added: eligibility, observed event weights, and late evidence change the same order contributions, and the rates have different denominators. The simulator deliberately includes a correlation between replay frequency and handover speed to make its bias visible; this is not an empirical claim about retail operations.

## Metric contract

- **Grain:** one OMS order ID. Deduplicate POS handover events to the first event timestamp **among events observed on or before the report cut**.
- **Eligibility:** active in the fictional OMS order snapshot and pickup channel. Cancels and home shipments are excluded. This fixture is not a full order-state history, does not infer cancellations from event absence, and never treats an acknowledgment as fulfillment.
- **On time:** eligible plus a known handover timestamp no later than the pickup promise. Missing or late handover evidence contributes zero to the numerator and one to the denominator.
- **Two clocks:** POS event timestamp measures the SLA; observation timestamp controls report availability. Both boundaries are inclusive.
- **Snapshot:** synthetic weeks each close at 12:00 on the first day after the cohort week. Assignment to a cohort is by the OMS order's fixture week. Times are shared minute counters, not real store time zones or production cutoffs.
- **Aggregation:** use sums of numerator and denominator and divide once. Never average store or weekly rates. The chart intentionally narrows its vertical scale to show the gaps; the two lines share a scale.

## Data and implementation

515,582 seeded synthetic source rows across 120 stores, four regions and 16 cohorts: **160,000 OMS orders + 355,582 POS signals**. POS contains acknowledgments, handovers, late observations, absent handovers and correlated replays. The generator varies order mix and source behavior by region and week. No customer, employer or proprietary data are used.

**build.py** creates both tables in in-memory SQLite, collapses event evidence to order grain with a SQL conditional aggregation, applies each hypothesized mutation in Python, and emits compact **snapshot.js** aggregates plus inspectable synthetic order examples. The browser does not ship the raw dataset and requires no network or external chart libraries. The first changed order per mode and region is an illustrative trace, not a prevalence estimate.

## Reproduce and test

Requires Python 3 with SQLite support and a modern browser. No Python dependencies.

    python build.py
    python -m unittest -v
    python -m http.server 8000

Open http://localhost:8000 or open index.html directly. The generated snapshot.js is tracked. To check reproducibility, run **python build.py --output /tmp/snapshot.js** and compare with the tracked file. Optional browser smoke test with Playwright installed: **BROWSER_EXECUTABLE=/usr/bin/chromium node smoke.cjs**.

## Handoff and approval

1. **Engineering:** materialize one eligible per-order evidence row; add uniqueness and scope assertions before the reporting join.
2. **BI owner:** publish the calculation, population and snapshot cutoff as a versioned contract. Handle legitimate backfills as explicit restatements, not quiet revisions.
3. **Operations UAT:** assert expected numerator and denominator separately, verify each mutation trips its corresponding test, and review regional and week differences and order traces.
4. **Release QA:** require signed exception handling for unknown or missing source evidence and explicit versioning of intentional definition changes. Passing the control fixture is not a live-deployment approval.

**Skills demonstrated:** business rules and acceptance criteria, SQL joins and grain, data governance, point-in-time reporting, Python test automation, root-cause communication, and front-end BI presentation. This independent synthetic exercise makes no claim of measured employer savings or production results.

### Interactive reporting window and review threshold

Combine the release candidate, region, reporting window, inspected week and review threshold. The release strip compares numerator and denominator over the selected weeks. The trend still shows all 16 weeks for context; the order evidence is a representative changed order for the selected region and build, not a sample randomly drawn from the selected week. The threshold prioritizes review but never turns a known contract violation into a pass. Reset restores the original comparison.
