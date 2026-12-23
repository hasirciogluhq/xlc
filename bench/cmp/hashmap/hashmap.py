# cmp twin of hashmap.xl.
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../lib/bench"))
from bench import M64, mark_now, report, rng, selected, want

N = 1000000
LOOKUP_ROUNDS = 3
ITER_PASSES = 20
NS = 500000


def keys(n, seed):
    r = rng(seed)
    return [r() for _ in range(n)]


def filled(k):
    m = {}
    for i, key in enumerate(k):
        m[key] = i
    return m


def names(n, step):
    return [f"key{i * step % n}" for i in range(n)]


def insert():
    k = keys(N, 1)
    t0 = mark_now()
    m = {}
    for i, key in enumerate(k):
        m[key] = i
    report("insert", t0, len(m))


def lookup_hit():
    k = keys(N, 2)
    m = filled(k)
    t0 = mark_now()
    total = 0
    for round_ in range(LOOKUP_ROUNDS):
        for key in k:
            v = m.get(key)
            if v is not None:
                total += v + round_
    report("lookup-hit", t0, total)


def lookup_miss():
    k = keys(N, 3)
    m = filled(k)
    miss = keys(N, 33)
    mask = M64
    t0 = mark_now()
    total = 0
    for round_ in range(LOOKUP_ROUNDS):
        for key in miss:
            v = m.get(key + round_ & mask)
            if v is not None:
                total += v
            else:
                total += 1
    report("lookup-miss", t0, total)


def remove():
    k = keys(N, 4)
    m = filled(k)
    t0 = mark_now()
    total = 0
    for i in range(N // 2):
        v = m.pop(k[i * 2], None)
        if v is not None:
            total += v
    report("remove", t0, total + len(m))


def iterate():
    k = keys(N, 5)
    m = filled(k)
    t0 = mark_now()
    total = 0
    for pass_ in range(ITER_PASSES):
        for key, v in m.items():
            total += (key ^ v) + pass_
    report("iterate", t0, total)


def string_keys():
    ins = names(NS, 1)
    probes = names(NS, 7919)
    t0 = mark_now()
    m = {}
    j = 0
    while ins:
        m[ins.pop()] = j
        j += 1
    total = 0
    while probes:
        v = m.get(probes.pop())
        if v is not None:
            total += v + 1
    report("string-keys", t0, total + len(m))


def main():
    sel = selected()
    if want(sel, 1):
        insert()
    if want(sel, 2):
        lookup_hit()
    if want(sel, 3):
        lookup_miss()
    if want(sel, 4):
        remove()
    if want(sel, 5):
        iterate()
    if want(sel, 6):
        string_keys()


main()
