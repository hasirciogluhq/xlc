# cmp twin of primes.xl.
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../lib/bench"))
from bench import mark_now, report, rng, selected, want

LIMIT = 20000000


def sieve():
    limit = LIMIT
    t0 = mark_now()
    s = bytearray(b"\x01") * (limit + 1)
    s[0] = 0
    s[1] = 0
    i = 2
    while i * i <= limit:
        if s[i]:
            for j in range(i * i, limit + 1, i):
                s[j] = 0
        i += 1
    count = 0
    total = 0
    for k, prime in enumerate(s):
        if prime:
            count += 1
            total += k
    report("sieve", t0, total * 31 + count)


# Written out as in the other twins, not the built-in pow(a, e, m).
def pow_mod(a, e, m):
    r = 1
    b = a % m
    while e > 0:
        if e & 1:
            r = r * b % m
        b = b * b % m
        e >>= 1
    return r


def witness(a, n, d, s):
    x = pow_mod(a, d, n)
    if x == 1 or x == n - 1:
        return False
    for _ in range(1, s):
        x = x * x % n
        if x == n - 1:
            return False
    return True


def is_prime(n):
    if n < 2:
        return False
    if n % 2 == 0:
        return n == 2
    d = n - 1
    s = 0
    while d % 2 == 0:
        d //= 2
        s += 1
    if n not in (2, 7, 61):
        if witness(2, n, d, s) or witness(7, n, d, s) or witness(61, n, d, s):
            return False
    return True


def miller_rabin():
    t0 = mark_now()
    count = 0
    total = 0
    n = 1000000001
    for _ in range(400000):
        if is_prime(n):
            count += 1
            total += n
        n += 2
    report("miller-rabin", t0, total * 31 + count)


# Written out as in the other twins, not math.gcd.
def gcd(x, y):
    while y:
        x, y = y, x % y
    return x


def gcds():
    r = rng(31)
    t0 = mark_now()
    total = 0
    for _ in range(3000000):
        a = r() % 1000000000 + 1
        b = r() % 1000000000 + 1
        total += gcd(a, b)
    report("gcd", t0, total)


def main():
    sel = selected()
    if want(sel, 1):
        sieve()
    if want(sel, 2):
        miller_rabin()
    if want(sel, 3):
        gcds()


main()
