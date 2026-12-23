# cmp twin of sort10.xl.
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../lib/bench"))
from bench import mark_now, report, rng, selected, want

N = 1000000
NS = 10000


def fill(n, seed):
    r = rng(seed)
    return [r() % 1000000000 for _ in range(n)]


def digest(v):
    total = 0
    before = 0
    for i, x in enumerate(v, 1):
        if before > x:
            return 0
        total += x * i
        before = x
    return total


def bubble(a):
    end = len(a)
    while end > 1:
        swapped = False
        for i in range(1, end):
            if a[i - 1] > a[i]:
                a[i - 1], a[i] = a[i], a[i - 1]
                swapped = True
        if not swapped:
            return
        end -= 1


def selection(a):
    n = len(a)
    for i in range(n):
        m = i
        for j in range(i + 1, n):
            if a[j] < a[m]:
                m = j
        a[i], a[m] = a[m], a[i]


def insertion(a, lo, hi):
    for i in range(lo + 1, hi):
        x = a[i]
        j = i
        while j > lo and a[j - 1] > x:
            a[j] = a[j - 1]
            j -= 1
        a[j] = x


def shell(a):
    n = len(a)
    h = 1
    while h < n // 3:
        h = h * 3 + 1
    while h >= 1:
        for i in range(h, n):
            x = a[i]
            j = i
            while j >= h and a[j - h] > x:
                a[j] = a[j - h]
                j -= h
            a[j] = x
        h //= 3


def comb(a):
    n = len(a)
    gap = n
    in_order = False
    while not in_order:
        gap = gap * 10 // 13
        if gap <= 1:
            gap = 1
            in_order = True
        for i in range(n - gap):
            if a[i] > a[i + gap]:
                a[i], a[i + gap] = a[i + gap], a[i]
                in_order = False


def quick(a, lo, hi):
    if hi - lo < 16:
        insertion(a, lo, hi)
        return
    mid = (lo + hi) // 2
    if a[mid] < a[lo]:
        a[mid], a[lo] = a[lo], a[mid]
    if a[hi - 1] < a[lo]:
        a[hi - 1], a[lo] = a[lo], a[hi - 1]
    if a[hi - 1] < a[mid]:
        a[hi - 1], a[mid] = a[mid], a[hi - 1]
    pivot = a[mid]
    i = lo
    j = hi - 1
    while True:
        while a[i] < pivot:
            i += 1
        while a[j] > pivot:
            j -= 1
        if i >= j:
            break
        a[i], a[j] = a[j], a[i]
        i += 1
        j -= 1
    quick(a, lo, j + 1)
    quick(a, j + 1, hi)


def merge(a, t, lo, hi):
    if hi - lo < 2:
        return
    mid = (lo + hi) // 2
    merge(a, t, lo, mid)
    merge(a, t, mid, hi)
    i = lo
    j = mid
    k = lo
    while i < mid and j < hi:
        if a[j] < a[i]:
            t[k] = a[j]
            j += 1
        else:
            t[k] = a[i]
            i += 1
        k += 1
    while i < mid:
        t[k] = a[i]
        i += 1
        k += 1
    while j < hi:
        t[k] = a[j]
        j += 1
        k += 1
    a[lo:hi] = t[lo:hi]


def sift_down(a, root, end):
    while root * 2 + 1 < end:
        child = root * 2 + 1
        if child + 1 < end and a[child] < a[child + 1]:
            child += 1
        if a[root] >= a[child]:
            return
        a[root], a[child] = a[child], a[root]
        root = child


def heap(a):
    n = len(a)
    for i in range(n // 2 - 1, -1, -1):
        sift_down(a, i, n)
    for end in range(n - 1, 0, -1):
        a[0], a[end] = a[end], a[0]
        sift_down(a, 0, end)


def radix(a, t):
    """Four passes of eight bits, so the result ends in `a`."""
    src = a
    dst = t
    for shift in range(0, 32, 8):
        cnt = [0] * 256
        for x in src:
            cnt[x >> shift & 0xFF] += 1
        pos = 0
        for i in range(256):
            c = cnt[i]
            cnt[i] = pos
            pos += c
        for x in src:
            d = x >> shift & 0xFF
            dst[cnt[d]] = x
            cnt[d] += 1
        src, dst = dst, src


def main():
    sel = selected()
    if want(sel, 1):
        v = fill(NS, 1)
        t0 = mark_now()
        bubble(v)
        report("bubble", t0, digest(v))
    if want(sel, 2):
        v = fill(NS, 2)
        t0 = mark_now()
        selection(v)
        report("selection", t0, digest(v))
    if want(sel, 3):
        v = fill(NS, 3)
        t0 = mark_now()
        insertion(v, 0, len(v))
        report("insertion", t0, digest(v))
    if want(sel, 4):
        v = fill(N, 4)
        t0 = mark_now()
        shell(v)
        report("shell", t0, digest(v))
    if want(sel, 5):
        v = fill(N, 5)
        t0 = mark_now()
        comb(v)
        report("comb", t0, digest(v))
    if want(sel, 6):
        v = fill(N, 6)
        t0 = mark_now()
        quick(v, 0, len(v))
        report("quick", t0, digest(v))
    if want(sel, 7):
        v = fill(N, 7)
        buf = fill(N, 70)
        t0 = mark_now()
        merge(v, buf, 0, len(v))
        report("merge", t0, digest(v))
    if want(sel, 8):
        v = fill(N, 8)
        t0 = mark_now()
        heap(v)
        report("heap", t0, digest(v))
    if want(sel, 9):
        v = fill(N, 9)
        buf = fill(N, 90)
        t0 = mark_now()
        radix(v, buf)
        report("radix", t0, digest(v))
    if want(sel, 10):
        v = fill(N, 10)
        t0 = mark_now()
        v.sort()
        report("std-sort", t0, digest(v))


if __name__ == "__main__":
    main()
