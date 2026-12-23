// cmp twin of search.xl.
#include "../../lib/bench/bench.h"

enum {
    N = 1048576,
    LOOKUPS = 2000000,
    TABLE_BITS = 21,
};

static usize lower_bound(const u64 *a, usize n, u64 x) {
    usize lo = 0;
    usize hi = n;
    while (lo < hi) {
        usize mid = lo + (hi - lo) / 2;
        if (a[mid] < x) {
            lo = mid + 1;
        } else {
            hi = mid;
        }
    }
    return lo;
}

static void binary_search(void) {
    u64 *v = alloc(N * sizeof *v);
    for (usize i = 0; i < N; i++) v[i] = (u64)i * 3;
    Rng r = rng(7);
    Mark t0 = mark_now();
    u64 sum = 0;
    for (int i = 0; i < LOOKUPS; i++) sum += lower_bound(v, N, rng_next(&r) % ((u64)N * 3));
    report("binary-search", t0, sum);
    free(v);
}

static usize slot_of(u64 key) { return (key * 0x9e3779b97f4a7c15u) >> (64 - TABLE_BITS); }

static u64 *zeros(usize n) {
    u64 *p = calloc(n, sizeof *p);
    if (!p) abort();
    return p;
}

static void open_addressing(void) {
    usize cap = (usize)1 << TABLE_BITS;
    usize mask = cap - 1;
    u64 *k = zeros(cap);
    u64 *w = zeros(cap);
    Mark t0 = mark_now();
    Rng r = rng(11);
    for (u64 i = 0; i < N; i++) {
        u64 key = rng_next(&r) | 1;
        usize s = slot_of(key);
        while (k[s] != 0 && k[s] != key) s = (s + 1) & mask;
        k[s] = key;
        w[s] = i;
    }
    u64 sum = 0;
    u64 found = 0;
    r = rng(11);
    Rng miss = rng(12);
    for (int i = 0; i < LOOKUPS; i++) {
        u64 key = rng_next(i % 2 == 0 ? &r : &miss) | 1;
        usize s = slot_of(key);
        while (k[s] != 0) {
            if (k[s] == key) {
                sum += w[s];
                found++;
                break;
            }
            s = (s + 1) & mask;
        }
    }
    report("open-addressing", t0, sum * 31 + found);
    free(k);
    free(w);
}

int main(int argc, char **argv) {
    u64 sel = selected(argc, argv);
    if (want(sel, 1)) binary_search();
    if (want(sel, 2)) open_addressing();
    return 0;
}
