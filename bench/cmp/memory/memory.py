# cmp twin of memory.xl.
import os
import sys
from array import array

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../lib/bench"))
from bench import M64, mark_now, report, rng, selected, want

WORDS = 8388608
BYTES = 67108864
COPY_ROUNDS = 20
FILL_ROUNDS = 20
MOVE_ROUNDS = 20
NODES = 1000000
NODE_ROUNDS = 4
CHASE_N = 16777216
CHASE_STEPS = 4000000
SIDE = 4096
ROW_ROUNDS = 16
COL_ROUNDS = 1
GOLDEN = 0x9E3779B97F4A7C15


class Node:
    __slots__ = ("a", "b", "c", "d")

    def __init__(self, a, b, c, d):
        self.a = a
        self.b = b
        self.c = c
        self.d = d


def pattern_bytes(n):
    return bytearray(i * GOLDEN >> 56 & 255 for i in range(n))


def sample_bytes(p):
    total = 0
    for i in range(0, len(p), 4099):
        total = (total * 31 + p[i]) & M64
    return total


def copy_case():
    src = array("Q", (i * GOLDEN & M64 for i in range(WORDS)))
    dst = array("Q", range(WORDS))
    t0 = mark_now()
    total = 0
    for r in range(COPY_ROUNDS):
        src[r] = (src[r] + r) & M64
        dst[:] = src
        total += dst[r * 1000003 % WORDS]
    total += sample_bytes(memoryview(dst).cast("B"))
    report("memcpy", t0, total)


def fill_case():
    buf = pattern_bytes(BYTES)
    t0 = mark_now()
    total = 0
    for r in range(FILL_ROUNDS):
        # bytearray has no fill: this is a fill of a new object and a copy.
        buf[:] = bytes([(r * 37 + 1) & 255]) * BYTES
        total += sample_bytes(buf)
    report("memset", t0, total)


def move_case():
    # A slice of a memoryview is no copy, and its assignment allows an overlap.
    buf = memoryview(pattern_bytes(BYTES))
    t0 = mark_now()
    total = 0
    for r in range(MOVE_ROUNDS):
        off = 1 + r % 7
        if r % 2 == 0:
            buf[: BYTES - off] = buf[off:]
        else:
            buf[off:] = buf[: BYTES - off]
        total += buf[r * 1000003 % BYTES]
    total += sample_bytes(buf)
    report("memmove", t0, total)


def alloc_case():
    ptrs = []
    t0 = mark_now()
    total = 0
    for r in range(NODE_ROUNDS):
        for x in range(NODES):
            ptrs.append(Node(x, x * 3, r, x ^ r))
        for p in ptrs:
            total += p.a + p.b * p.c + p.d
        ptrs.clear()
    report("alloc-small", t0, total)


def chase_case():
    following = array("I", range(CHASE_N))
    r = rng(5)
    for i in range(CHASE_N - 1, 0, -1):
        j = r() % i
        following[i], following[j] = following[j], following[i]
    t0 = mark_now()
    k = 0
    total = 0
    for _ in range(CHASE_STEPS):
        k = following[k]
        total += k
    report("pointer-chase", t0, total)


def matrix():
    return array("I", (i * 2654435761 & 0xFFFFFFFF for i in range(SIDE * SIDE)))


def row_case():
    m = matrix()
    t0 = mark_now()
    total = 0
    for _ in range(ROW_ROUNDS):
        for r in range(SIDE):
            s = 0
            for i in range(r * SIDE, (r + 1) * SIDE):
                s += m[i]
            total = (total * 31 + s) & M64
    report("sum-rows", t0, total)


def col_case():
    m = matrix()
    t0 = mark_now()
    total = 0
    for _ in range(COL_ROUNDS):
        for c in range(SIDE):
            s = 0
            for i in range(c, SIDE * SIDE, SIDE):
                s += m[i]
            total = (total * 31 + s) & M64
    report("sum-cols", t0, total)


def main():
    sel = selected()
    if want(sel, 1):
        copy_case()
    if want(sel, 2):
        fill_case()
    if want(sel, 3):
        move_case()
    if want(sel, 4):
        alloc_case()
    if want(sel, 5):
        chase_case()
    if want(sel, 6):
        row_case()
    if want(sel, 7):
        col_case()


if __name__ == "__main__":
    main()
