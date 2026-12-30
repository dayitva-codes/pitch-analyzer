"""Does the score agree with people? The usual research measures, for talks that people have rated."""
import math

import numpy as np


def ranks(a):
    a = np.asarray(a, dtype=float)
    return np.array([(np.sum(a < v) + np.sum(a <= v) + 1) / 2 for v in a])


def spearman(a, b):
    """1 means the same order, -1 the opposite order, 0 no link."""
    x, y = ranks(a), ranks(b)
    x, y = x - x.mean(), y - y.mean()
    d = math.sqrt(float((x @ x) * (y @ y)))
    return float(x @ y) / d if d else None


def ndcg(pred, truth, k=10):
    """Are the best talks near the top of the app's list?"""

    def gain(by):
        order = sorted(range(len(by)), key=lambda i: -by[i])[:k]
        return sum((2 ** truth[i] - 1) / math.log2(p + 2) for p, i in enumerate(order))

    return gain(pred) / gain(truth)


def alpha(units):
    """Krippendorff's alpha: do the raters agree with each other? Above 0.67 is usable."""
    units = [u for u in units if len(u) > 1]
    every = [v for u in units for v in u]
    n = len(every)
    if n < 2:
        return None
    within = sum(sum((a - b) ** 2 for a in u for b in u) / (len(u) - 1) for u in units)
    overall = sum((a - b) ** 2 for a in every for b in every)
    return 1 - (within / n) / (overall / (n * (n - 1))) if overall else None


def bootstrap(fn, a, b, runs=1000, seed=7):
    """How sure is the figure? Draw the talks again a thousand times and see how far it moves."""
    out = []
    for _ in range(runs):
        pick = []
        for _ in a:
            seed = seed * 16807 % 2147483647
            pick.append(int(seed / 2147483647 * len(a)))
        v = fn([a[i] for i in pick], [b[i] for i in pick])
        if v is not None:
            out.append(v)
    out.sort()
    return [out[int(len(out) * 0.025)], out[int(len(out) * 0.975)]] if out else [None, None]


def study(talks):
    """talks: [{overall, human, ratings: [[score per rater] per criterion]}]"""
    many = [t for t in talks if t["raters"] > 1]
    app, people = [t["overall"] for t in talks], [t["human"] for t in talks]
    out = {"rated": len(talks), "alpha": alpha([c for t in many for c in t["ratings"]]) if len(many) >= 5 else None, "many": len(many)}
    if len(talks) >= 8:
        out.update(spearman=spearman(app, people), ci=bootstrap(spearman, app, people), ndcg=ndcg(app, people))
    return out
