# cmp twin of strings.xl.
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../lib/bench"))
from bench import M64, mark_now, report, rng, selected, want

LEN = 8388608
PLEN = 10


def naive(t, p):
    m = len(p)
    total = 0
    for i in range(len(t) - m + 1):
        j = 0
        while j < m and t[i + j] == p[j]:
            j += 1
        if j == m:
            total += i + 1
    return total


def kmp(t, p):
    m = len(p)
    fail = [0] * m
    k = 0
    for i in range(1, m):
        while k > 0 and p[i] != p[k]:
            k = fail[k - 1]
        if p[i] == p[k]:
            k += 1
        fail[i] = k
    total = 0
    q = 0
    for i, c in enumerate(t):
        while q > 0 and c != p[q]:
            q = fail[q - 1]
        if c == p[q]:
            q += 1
        if q == m:
            total += (i + 1 - m) + 1
            q = fail[q - 1]
    return total


def rabin_karp(t, p):
    n = len(t)
    m = len(p)
    base = 257
    top = 1
    hp = 0
    ht = 0
    for i in range(m):
        hp = (hp * base + p[i]) & M64
        ht = (ht * base + t[i]) & M64
        if i > 0:
            top = top * base & M64
    total = 0
    i = 0
    while True:
        if ht == hp:
            j = 0
            while j < m and t[i + j] == p[j]:
                j += 1
            if j == m:
                total += i + 1
        if i + m >= n:
            break
        ht = ((ht - t[i] * top) * base + t[i + m]) & M64
        i += 1
    return total


def main():
    sel = selected()
    r = rng(61)
    text = bytes(97 + r() % 4 for _ in range(LEN))
    pat = text[LEN // 2 : LEN // 2 + PLEN]

    if want(sel, 1):
        t0 = mark_now()
        report("naive", t0, naive(text, pat))
    if want(sel, 2):
        t0 = mark_now()
        report("kmp", t0, kmp(text, pat))
    if want(sel, 3):
        t0 = mark_now()
        report("rabin-karp", t0, rabin_karp(text, pat))


if __name__ == "__main__":
    main()
