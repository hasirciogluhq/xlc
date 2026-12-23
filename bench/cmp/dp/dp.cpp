// cmp twin of dp.xl.
#include "../../lib/bench/bench.h"

#include <algorithm>
#include <numeric>
#include <vector>

static std::vector<u8> dna(usize n, u64 seed) {
    Rng r = rng(seed);
    std::vector<u8> v(n);
    for (u8 &x : v) x = static_cast<u8>(rng_next(&r) % 4);
    return v;
}

static void lcs() {
    const usize n = 5000;
    const auto a = dna(n, 51);
    const auto b = dna(n, 52);
    std::vector<u32> row(n + 1);
    const Mark t0 = mark_now();
    for (usize i = 1; i <= n; i++) {
        u32 diag = 0;
        for (usize j = 1; j <= n; j++) {
            const u32 up = row[j];
            if (a[i - 1] == b[j - 1]) {
                row[j] = diag + 1;
            } else if (row[j - 1] > up) {
                row[j] = row[j - 1];
            }
            diag = up;
        }
    }
    report("lcs", t0, row[n]);
}

static void levenshtein() {
    const usize n = 4000;
    const auto a = dna(n, 53);
    const auto b = dna(n, 54);
    std::vector<u32> row(n + 1);
    std::iota(row.begin(), row.end(), 0u);
    const Mark t0 = mark_now();
    for (usize i = 1; i <= n; i++) {
        u32 diag = row[0];
        row[0] = static_cast<u32>(i);
        for (usize j = 1; j <= n; j++) {
            const u32 up = row[j];
            const u32 change = diag + (a[i - 1] == b[j - 1] ? 0 : 1);
            row[j] = std::min({change, up + 1, row[j - 1] + 1});
            diag = up;
        }
    }
    report("levenshtein", t0, row[n]);
}

static void knapsack() {
    struct Item {
        u32 weight;
        u32 value;
    };
    const usize cap = 20000;
    Rng r = rng(55);
    std::vector<Item> items(1000);
    for (Item &it : items) {
        it.weight = static_cast<u32>(rng_next(&r) % 200 + 1);
        it.value = static_cast<u32>(rng_next(&r) % 1000 + 1);
    }
    std::vector<u64> dp(cap + 1);
    const Mark t0 = mark_now();
    for (const Item &it : items) {
        const usize w = it.weight;
        const u64 v = it.value;
        for (usize c = cap; c >= w; c--) dp[c] = std::max(dp[c], dp[c - w] + v);
    }
    report("knapsack", t0, dp[cap]);
}

int main(int argc, char **argv) {
    const u64 sel = selected(argc, argv);
    if (want(sel, 1)) lcs();
    if (want(sel, 2)) levenshtein();
    if (want(sel, 3)) knapsack();
}
