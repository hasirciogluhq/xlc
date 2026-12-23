# cmp twin of hash.xl.
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../lib/bench"))
from bench import M64, mark_now, report, rng, selected, want

LEN = 16777216
WORDS = 4194304
ROUNDS = 2


def make_bytes(n):
    r = rng(21)
    return bytes(r() >> 56 for _ in range(n))


def make_words(n):
    r = rng(22)
    return [r() for _ in range(n)]


def fnv1a(p):
    mask = M64
    h = 0xCBF29CE484222325
    for b in p:
        h = (h ^ b) * 0x100000001B3 & mask
    return h


def crc_table():
    t = []
    for c in range(256):
        for _ in range(8):
            c = 0xEDB88320 ^ (c >> 1) if c & 1 else c >> 1
        t.append(c)
    return t


def crc32(t, p):
    c = 0xFFFFFFFF
    for b in p:
        c = t[(c ^ b) & 0xFF] ^ (c >> 8)
    return c ^ 0xFFFFFFFF


def adler32(p):
    a = 1
    b = 0
    for x in p:
        a = (a + x) % 65521
        b = (b + a) % 65521
    return b << 16 | a


def djb2(p):
    mask = M64
    h = 5381
    for b in p:
        h = h * 33 + b & mask
    return h


P1 = 0x9E3779B185EBCA87
P2 = 0xC2B2AE3D27D4EB4F


def rotl(x, k):
    return (x << k | x >> (64 - k)) & M64


def xx_words(p, n):
    """The first n words of p. The lane step is written out: a call costs more than its work."""
    mask = M64
    p1 = P1
    p2 = P2
    a = P1 + P2 & M64
    b = P2
    c = 0
    d = -P1 & M64
    for i in range(0, n, 4):
        a = a + p[i] * p2 & mask
        a = ((a << 31 | a >> 33) & mask) * p1 & mask
        b = b + p[i + 1] * p2 & mask
        b = ((b << 31 | b >> 33) & mask) * p1 & mask
        c = c + p[i + 2] * p2 & mask
        c = ((c << 31 | c >> 33) & mask) * p1 & mask
        d = d + p[i + 3] * p2 & mask
        d = ((d << 31 | d >> 33) & mask) * p1 & mask
    return rotl(a, 1) + rotl(b, 7) + rotl(c, 12) + rotl(d, 18) & M64


def mix_sum(n):
    """The sum of the splitmix64 finalizer of 0..n, written out in the loop."""
    mask = M64
    total = 0
    for i in range(n):
        z = i + 0x9E3779B97F4A7C15 & mask
        z = (z ^ (z >> 30)) * 0xBF58476D1CE4E5B9 & mask
        z = (z ^ (z >> 27)) * 0x94D049BB133111EB & mask
        total = total + (z ^ (z >> 31)) & mask
    return total


def main():
    sel = selected()
    if want(sel, 1):
        buf = make_bytes(LEN)
        t0 = mark_now()
        total = 0
        for r in range(ROUNDS):
            total ^= fnv1a(buf[: LEN - r])
        report("fnv1a", t0, total)
    if want(sel, 2):
        buf = make_bytes(LEN)
        table = crc_table()
        t0 = mark_now()
        total = 0
        for r in range(ROUNDS):
            total = total * 31 + crc32(table, buf[: LEN - r])
        report("crc32", t0, total)
    if want(sel, 3):
        buf = make_bytes(LEN)
        t0 = mark_now()
        total = 0
        for r in range(ROUNDS):
            total = total * 31 + adler32(buf[: LEN - r])
        report("adler32", t0, total)
    if want(sel, 4):
        buf = make_bytes(LEN)
        t0 = mark_now()
        total = 0
        for r in range(ROUNDS):
            total ^= djb2(buf[: LEN - r])
        report("djb2", t0, total)
    if want(sel, 5):
        words = make_words(WORDS)
        t0 = mark_now()
        total = 0
        for r in range(ROUNDS * 4):
            total = total * 31 + xx_words(words, WORDS - r * 4) & M64
        report("xxh64-words", t0, total)
        del words
    if want(sel, 6):
        t0 = mark_now()
        report("splitmix64", t0, mix_sum(LEN * ROUNDS))


main()
