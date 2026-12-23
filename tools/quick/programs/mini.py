# The Python twin of mini.xl: the same work, written the plain way, with the same checksums.
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../../bench/lib/bench"))
from bench import M64, mark_now, report, rng, selected, want

GRID = 400


def fib(n):
    return n if n < 2 else fib(n - 1) + fib(n - 2)


def sieve(n):
    v = bytearray()
    for _ in range(n):
        v.append(1)
    c = 0
    for i in range(2, n):
        if v[i] == 0:
            continue
        c += 1
        for j in range(i * i, n, i):
            v[j] = 0
    return c


def quick(a, lo, hi):
    if lo >= hi:
        return
    p = a[(lo + hi) // 2]
    i, j = lo, hi
    while i <= j:
        while a[i] < p:
            i += 1
        while a[j] > p:
            j -= 1
        if i <= j:
            a[i], a[j] = a[j], a[i]
            i += 1
            j -= 1
    quick(a, lo, j)
    quick(a, i, hi)


def insertion(a):
    for i in range(1, len(a)):
        x = a[i]
        j = i
        while j > 0 and a[j - 1] > x:
            a[j] = a[j - 1]
            j -= 1
        a[j] = x


def matmul(a, b, c, n):
    for i in range(n):
        for j in range(n):
            s = 0.0
            for k in range(n):
                s += a[i * n + k] * b[k * n + j]
            c[i * n + j] = s


def collatz(n):
    best = 0
    for i in range(1, n):
        x, s = i, 0
        while x != 1:
            x = x // 2 if x % 2 == 0 else x * 3 + 1
            s += 1
        if s > best:
            best = s
    return best


def widths(n):
    a, d, total = 1, 9, 0
    for i in range(1, n):
        a = (a * 5 + i) & 0xFF
        b = i % 4001 - 2000
        # The others divide towards zero.
        c = b * 3 // 7 if b >= 0 else -(-b * 3 // 7)
        d ^= (i << (i % 13)) & 0xFFFFFFFF
        total += a + c + 5000 + d % (i % 97 + 1) + i // 1000
    return total & M64


def filled(n):
    r = rng(7)
    return [r() for _ in range(n)]


def digest(v):
    h = 14695981039346656037
    for x in v:
        h = (h ^ x) * 1099511628211 & M64
    return h


def letters(count, n):
    """Values 0 to n - 1, n at most 256."""
    r = rng(11)
    return bytes([(r() >> 40) % n for _ in range(count)])


def occurrences(s, p):
    count = 0
    m = len(p)
    for i in range(len(s) - m + 1):
        j = 0
        while j < m and s[i + j] == p[j]:
            j += 1
        if j == m:
            count += i
    return count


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


def lcs(a, b, row):
    for x in a:
        diagonal = 0
        for j in range(len(b)):
            up = row[j + 1]
            if x == b[j]:
                row[j + 1] = diagonal + 1
            elif row[j] > up:
                row[j + 1] = row[j]
            diagonal = up
    return row[len(b)]


def bfs(wall, dist, queue):
    """Steps from the corner over the cells whose wall is not 0; the sum of the distances."""
    head, tail, total = 0, 1, 0
    queue[0] = 0
    dist[0] = 1
    while head < tail:
        at = queue[head]
        head += 1
        d = dist[at]
        total += d
        x, y = at % GRID, at // GRID
        for k in range(4):
            to = at
            if k == 0 and x > 0:
                to = at - 1
            if k == 1 and x + 1 < GRID:
                to = at + 1
            if k == 2 and y > 0:
                to = at - GRID
            if k == 3 and y + 1 < GRID:
                to = at + GRID
            if dist[to] == 0 and wall[to] != 0:
                dist[to] = d + 1
                queue[tail] = to
                tail += 1
    return total


def lookups(v, probes):
    total = 0
    for i in range(probes):
        key = i * 7919 % 300000
        lo, hi = 0, len(v)
        while lo < hi:
            mid = (lo + hi) // 2
            if v[mid] < key:
                lo = mid + 1
            else:
                hi = mid
        total += lo
    return total


def ring(n):
    """One cycle through all of 0 to n - 1, in random order."""
    r = rng(13)
    v = list(range(n))
    for i in range(n - 1, 0, -1):
        j = (r() >> 20) % i
        v[i], v[j] = v[j], v[i]
    return v


def put_get():
    m = {}
    for i in range(60000):
        m[i * 7919] = i
    total = 0
    for i in range(120000):
        g = m.get(i * 7919)
        if g is not None:
            total += g
    return total


def push_clone():
    w = []
    for i in range(1000000):
        w.append(i * 3)
    return digest(w.copy())


def append():
    s = bytearray()
    for _ in range(500000):
        s += b"ab"
    return len(s)


def chase(v):
    at = total = 0
    for _ in range(1000000):
        at = v[at]
        total += at
    return total


def main():
    only = selected()
    if want(only, 1):
        t = mark_now()
        report("calls/fib", t, fib(30))
    if want(only, 2):
        t = mark_now()
        report("primes/sieve", t, sieve(2000000))
    if want(only, 3):
        v = filled(150000)
        t = mark_now()
        quick(v, 0, 149999)
        report("sort/quick", t, digest(v))
    if want(only, 4):
        v = filled(5000)
        t = mark_now()
        insertion(v)
        report("sort/insertion", t, digest(v))
    if want(only, 5):
        n = 150
        a = [float(i % 1000) for i in range(n * n)]
        b = [float(i % 7) for i in range(n * n)]
        c = [0.0] * (n * n)
        t = mark_now()
        matmul(a, b, c, n)
        report("numeric/matmul", t, int(c[500]))
    if want(only, 6):
        t = mark_now()
        report("loops/collatz", t, collatz(60000))
    if want(only, 7):
        t = mark_now()
        report("ints/widths", t, widths(2000000))
    if want(only, 8):
        t = mark_now()
        report("hashmap/put-get", t, put_get())
    if want(only, 9):
        t = mark_now()
        report("vec/push-clone", t, push_clone())
    if want(only, 10):
        t = mark_now()
        report("strings/append", t, append())
    if want(only, 11):
        v, p = letters(1000000, 4), letters(6, 4)
        t = mark_now()
        report("strings/search", t, occurrences(v, p))
    if want(only, 12):
        v, tab = letters(1000000, 256), crc_table()
        t = mark_now()
        report("hash/crc32", t, crc32(tab, v))
    if want(only, 13):
        v, row = letters(3000, 4), [0] * 1501
        t = mark_now()
        report("dp/lcs", t, lcs(v[:1500], v[1500:], row))
    if want(only, 14):
        wall, dist, queue = letters(GRID * GRID, 8), [0] * (GRID * GRID), [0] * (GRID * GRID)
        t = mark_now()
        report("graph/bfs", t, bfs(wall, dist, queue))
    if want(only, 15):
        v = [i * 3 for i in range(100000)]
        t = mark_now()
        report("search/binary", t, lookups(v, 150000))
    if want(only, 16):
        v = ring(65536)
        t = mark_now()
        report("memory/chase", t, chase(v))


main()
