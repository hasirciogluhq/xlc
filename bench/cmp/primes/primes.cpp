// cmp twin of primes.xl.
#include "../../lib/bench/bench.h"

#include <utility>
#include <vector>

constexpr usize LIMIT = 20000000;

static void sieve() {
    const Mark t0 = mark_now();
    std::vector<u8> s(LIMIT + 1, 1);
    s[0] = 0;
    s[1] = 0;
    for (usize i = 2; i * i <= LIMIT; i++) {
        if (s[i]) {
            for (usize j = i * i; j <= LIMIT; j += i) s[j] = 0;
        }
    }
    u64 count = 0;
    u64 sum = 0;
    for (usize k = 0; k < s.size(); k++) {
        if (s[k]) {
            count++;
            sum += k;
        }
    }
    report("sieve", t0, sum * 31 + count);
}

static u64 pow_mod(u64 a, u64 e, u64 m) {
    u64 r = 1;
    u64 b = a % m;
    for (; e > 0; e >>= 1) {
        if (e & 1) r = r * b % m;
        b = b * b % m;
    }
    return r;
}

static bool witness(u64 a, u64 n, u64 d, u64 s) {
    u64 x = pow_mod(a, d, n);
    if (x == 1 || x == n - 1) return false;
    for (u64 i = 1; i < s; i++) {
        x = x * x % n;
        if (x == n - 1) return false;
    }
    return true;
}

static bool is_prime(u64 n) {
    if (n < 2) return false;
    if (n % 2 == 0) return n == 2;
    u64 d = n - 1;
    u64 s = 0;
    while (d % 2 == 0) {
        d /= 2;
        s++;
    }
    if (n == 7 || n == 61) return true;
    for (const u64 a : {2, 7, 61}) {
        if (witness(a, n, d, s)) return false;
    }
    return true;
}

static void miller_rabin() {
    const Mark t0 = mark_now();
    u64 count = 0;
    u64 sum = 0;
    u64 n = 1000000001;
    for (int i = 0; i < 400000; i++, n += 2) {
        if (is_prime(n)) {
            count++;
            sum += n;
        }
    }
    report("miller-rabin", t0, sum * 31 + count);
}

static u64 gcd(u64 x, u64 y) {
    while (y != 0) x = std::exchange(y, x % y);
    return x;
}

static void gcds() {
    Rng r = rng(31);
    const Mark t0 = mark_now();
    u64 sum = 0;
    for (int i = 0; i < 3000000; i++) {
        const u64 a = rng_next(&r) % 1000000000 + 1;
        const u64 b = rng_next(&r) % 1000000000 + 1;
        sum += gcd(a, b);
    }
    report("gcd", t0, sum);
}

int main(int argc, char **argv) {
    const u64 sel = selected(argc, argv);
    if (want(sel, 1)) sieve();
    if (want(sel, 2)) miller_rabin();
    if (want(sel, 3)) gcds();
}
