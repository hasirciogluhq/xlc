# cmp twin of search.xl.
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../lib/bench"))
from bench import M64, mark_now, report, rng, selected, want

N = 1048576
LOOKUPS = 2000000
TABLE_BITS = 21
GOLDEN = 0x9E3779B97F4A7C15


def lower_bound(a, x):
    lo = 0
    hi = len(a)
    while lo < hi:
        mid = (lo + hi) // 2
        if a[mid] < x:
            lo = mid + 1
        else:
            hi = mid
    return lo


def binary_search():
    v = [i * 3 for i in range(N)]
    r = rng(7)
    t0 = mark_now()
    total = 0
    for _ in range(LOOKUPS):
        total += lower_bound(v, r() % (N * 3))
    report("binary-search", t0, total)


def slot_of(key):
    return (key * GOLDEN & M64) >> (64 - TABLE_BITS)


def open_addressing():
    cap = 1 << TABLE_BITS
    mask = cap - 1
    keys = [0] * cap
    values = [0] * cap
    t0 = mark_now()
    r = rng(11)
    for i in range(N):
        key = r() | 1
        s = slot_of(key)
        while keys[s] != 0 and keys[s] != key:
            s = (s + 1) & mask
        keys[s] = key
        values[s] = i
    total = 0
    found = 0
    r = rng(11)
    miss = rng(12)
    for i in range(LOOKUPS):
        key = (r() if i % 2 == 0 else miss()) | 1
        s = slot_of(key)
        while keys[s] != 0:
            if keys[s] == key:
                total += values[s]
                found += 1
                break
            s = (s + 1) & mask
    report("open-addressing", t0, total * 31 + found)


def main():
    sel = selected()
    if want(sel, 1):
        binary_search()
    if want(sel, 2):
        open_addressing()


if __name__ == "__main__":
    main()
