# cmp twin of dp.xl.
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../lib/bench"))
from bench import mark_now, report, rng, selected, want


def dna(n, seed):
    r = rng(seed)
    return bytes(r() % 4 for _ in range(n))


def lcs():
    n = 5000
    a = dna(n, 51)
    b = dna(n, 52)
    row = [0] * (n + 1)
    t0 = mark_now()
    for i in range(1, n + 1):
        ai = a[i - 1]
        diag = 0
        for j in range(1, n + 1):
            up = row[j]
            if ai == b[j - 1]:
                row[j] = diag + 1
            elif row[j - 1] > up:
                row[j] = row[j - 1]
            diag = up
    report("lcs", t0, row[n])


def levenshtein():
    n = 4000
    a = dna(n, 53)
    b = dna(n, 54)
    row = list(range(n + 1))
    t0 = mark_now()
    for i in range(1, n + 1):
        ai = a[i - 1]
        diag = row[0]
        row[0] = i
        for j in range(1, n + 1):
            up = row[j]
            best = diag if ai == b[j - 1] else diag + 1
            if up + 1 < best:
                best = up + 1
            if row[j - 1] + 1 < best:
                best = row[j - 1] + 1
            row[j] = best
            diag = up
    report("levenshtein", t0, row[n])


def knapsack():
    cap = 20000
    r = rng(55)
    items = [(r() % 200 + 1, r() % 1000 + 1) for _ in range(1000)]
    dp = [0] * (cap + 1)
    t0 = mark_now()
    for w, v in items:
        for c in range(cap, w - 1, -1):
            take = dp[c - w] + v
            if take > dp[c]:
                dp[c] = take
    report("knapsack", t0, dp[cap])


def main():
    sel = selected()
    if want(sel, 1):
        lcs()
    if want(sel, 2):
        levenshtein()
    if want(sel, 3):
        knapsack()


main()
