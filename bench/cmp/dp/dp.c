// cmp twin of dp.xl.
#include "../../lib/bench/bench.h"

static u8 *dna(usize n, u64 seed) {
    Rng r = rng(seed);
    u8 *v = alloc(n);
    for (usize i = 0; i < n; i++) v[i] = (u8)(rng_next(&r) % 4);
    return v;
}

static void lcs(void) {
    usize n = 5000;
    u8 *a = dna(n, 51);
    u8 *b = dna(n, 52);
    u32 *row = alloc((n + 1) * sizeof *row);
    memset(row, 0, (n + 1) * sizeof *row);
    Mark t0 = mark_now();
    for (usize i = 1; i <= n; i++) {
        u32 diag = 0;
        for (usize j = 1; j <= n; j++) {
            u32 up = row[j];
            if (a[i - 1] == b[j - 1]) {
                row[j] = diag + 1;
            } else if (row[j - 1] > up) {
                row[j] = row[j - 1];
            }
            diag = up;
        }
    }
    report("lcs", t0, row[n]);
    free(row);
    free(b);
    free(a);
}

static void levenshtein(void) {
    usize n = 4000;
    u8 *a = dna(n, 53);
    u8 *b = dna(n, 54);
    u32 *row = alloc((n + 1) * sizeof *row);
    for (usize j = 0; j <= n; j++) row[j] = (u32)j;
    Mark t0 = mark_now();
    for (usize i = 1; i <= n; i++) {
        u32 diag = row[0];
        row[0] = (u32)i;
        for (usize j = 1; j <= n; j++) {
            u32 up = row[j];
            u32 best = diag + (a[i - 1] == b[j - 1] ? 0 : 1);
            if (up + 1 < best) best = up + 1;
            if (row[j - 1] + 1 < best) best = row[j - 1] + 1;
            row[j] = best;
            diag = up;
        }
    }
    report("levenshtein", t0, row[n]);
    free(row);
    free(b);
    free(a);
}

static void knapsack(void) {
    usize items = 1000;
    usize cap = 20000;
    Rng r = rng(55);
    u32 *w = alloc(items * sizeof *w);
    u32 *val = alloc(items * sizeof *val);
    for (usize i = 0; i < items; i++) {
        w[i] = (u32)(rng_next(&r) % 200 + 1);
        val[i] = (u32)(rng_next(&r) % 1000 + 1);
    }
    u64 *dp = alloc((cap + 1) * sizeof *dp);
    memset(dp, 0, (cap + 1) * sizeof *dp);
    Mark t0 = mark_now();
    for (usize i = 0; i < items; i++) {
        usize wi = w[i];
        u64 vi = val[i];
        for (usize c = cap; c >= wi; c--) {
            u64 take = dp[c - wi] + vi;
            if (take > dp[c]) dp[c] = take;
        }
    }
    report("knapsack", t0, dp[cap]);
    free(dp);
    free(val);
    free(w);
}

int main(int argc, char **argv) {
    u64 sel = selected(argc, argv);
    if (want(sel, 1)) lcs();
    if (want(sel, 2)) levenshtein();
    if (want(sel, 3)) knapsack();
    return 0;
}
