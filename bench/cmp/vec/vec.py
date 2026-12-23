# cmp twin of vec.xl.
import os
import sys
from array import array

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../lib/bench"))
from bench import mark_now, report, rng, selected, want

BIG = 20000000
MID = 10000000
SUM_PASSES = 5
REVERSE_PASSES = 11
CLONE_PASSES = 10
STRUCTS = 5000000
FRONT = 30000
PIECES = 20000000
POPS = 40000000


class Item:
    __slots__ = ("a", "b", "c")

    def __init__(self, a, b, c):
        self.a = a
        self.b = b
        self.c = c


def filled(v, n, seed):
    """Appends n values to v, a list or an array."""
    r = rng(seed)
    for _ in range(n):
        v.append(r())
    return v


def digest(v):
    total = len(v)
    for i in range(0, len(v), 997):
        total += v[i] * (i + 1)
    return total


def push_grow_case():
    t0 = mark_now()
    v = []
    for i in range(BIG):
        v.append(i * 3)
    report("push-grow", t0, digest(v))


def push_reserved_case():
    # A list has no reserve: it is made at its full length and then written.
    t0 = mark_now()
    v = [0] * BIG
    for i in range(BIG):
        v[i] = i * 3
    report("push-reserved", t0, digest(v))


def index_sum_case():
    v = filled([], BIG, 3)
    t0 = mark_now()
    total = 0
    for k in range(SUM_PASSES):
        for i in range(len(v)):
            total += v[i] ^ k
    report("index-sum", t0, total)


def pop_all_case():
    # An array: a list of this many integers takes 1.6 GB.
    v = filled(array("Q"), POPS, 4)
    t0 = mark_now()
    total = 0
    while v:
        total += v.pop()
    report("pop-all", t0, total)


def reverse_case():
    v = filled([], MID, 5)
    t0 = mark_now()
    for _ in range(REVERSE_PASSES):
        v.reverse()
    report("reverse", t0, digest(v))


def clone_case():
    v = filled([], MID, 6)
    t0 = mark_now()
    total = 0
    for k in range(CLONE_PASSES):
        c = v.copy()
        total += c[k * 1000] + c[len(c) - 1 - k]
    report("clone", t0, total)


def struct_vec_case():
    t0 = mark_now()
    v = []
    for x in range(STRUCTS):
        v.append(Item(x * 7, x ^ 0x5555, x >> 3))
    total = 0
    for it in v:
        total += it.a + it.b * 3 + it.c
    report("struct-vec", t0, total)


def insert_front_case():
    t0 = mark_now()
    v = []
    for i in range(FRONT):
        v.insert(0, i * 5 + 1)
    report("insert-front", t0, digest(v))


def string_build_case():
    t0 = mark_now()
    s = bytearray()
    for i in range(PIECES):
        k = i % 4
        if k == 0:
            s += b"ab"
        elif k == 1:
            s += b"xyz"
        elif k == 2:
            s += b"hello"
        else:
            s.append(120)
    count = 0
    for c in s:
        if c == 120:
            count += 1
    report("string-build", t0, count * 1000003 + len(s))


def main():
    sel = selected()
    if want(sel, 1):
        push_grow_case()
    if want(sel, 2):
        push_reserved_case()
    if want(sel, 3):
        index_sum_case()
    if want(sel, 4):
        pop_all_case()
    if want(sel, 5):
        reverse_case()
    if want(sel, 6):
        clone_case()
    if want(sel, 7):
        struct_vec_case()
    if want(sel, 8):
        insert_front_case()
    if want(sel, 9):
        string_build_case()


if __name__ == "__main__":
    main()
