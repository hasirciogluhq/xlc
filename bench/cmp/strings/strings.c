// cmp twin of strings.xl.
#include "../../lib/bench/bench.h"

enum {
    LEN = 8388608,
    PLEN = 10,
};

static u64 naive(const u8 *t, usize n, const u8 *p, usize m) {
    u64 sum = 0;
    for (usize i = 0; i < n - m + 1; i++) {
        usize j = 0;
        while (j < m && t[i + j] == p[j]) j++;
        if (j == m) sum += i + 1;
    }
    return sum;
}

static u64 kmp(const u8 *t, usize n, const u8 *p, usize m) {
    usize *fail = alloc(m * sizeof *fail);
    fail[0] = 0;
    usize k = 0;
    for (usize i = 1; i < m; i++) {
        while (k > 0 && p[i] != p[k]) k = fail[k - 1];
        if (p[i] == p[k]) k++;
        fail[i] = k;
    }
    u64 sum = 0;
    usize q = 0;
    for (usize i = 0; i < n; i++) {
        while (q > 0 && t[i] != p[q]) q = fail[q - 1];
        if (t[i] == p[q]) q++;
        if (q == m) {
            sum += (i + 1 - m) + 1;
            q = fail[q - 1];
        }
    }
    free(fail);
    return sum;
}

static u64 rabin_karp(const u8 *t, usize n, const u8 *p, usize m) {
    const u64 base = 257;
    u64 top = 1;
    u64 hp = 0;
    u64 ht = 0;
    for (usize i = 0; i < m; i++) {
        hp = hp * base + p[i];
        ht = ht * base + t[i];
        if (i > 0) top *= base;
    }
    u64 sum = 0;
    for (usize i = 0;; i++) {
        if (ht == hp) {
            usize j = 0;
            while (j < m && t[i + j] == p[j]) j++;
            if (j == m) sum += i + 1;
        }
        if (i + m >= n) break;
        ht = (ht - t[i] * top) * base + t[i + m];
    }
    return sum;
}

int main(int argc, char **argv) {
    u64 sel = selected(argc, argv);
    Rng r = rng(61);
    u8 *text = alloc(LEN);
    for (usize i = 0; i < LEN; i++) text[i] = (u8)('a' + rng_next(&r) % 4);
    u8 pat[PLEN];
    memcpy(pat, text + LEN / 2, PLEN);

    if (want(sel, 1)) {
        Mark t0 = mark_now();
        report("naive", t0, naive(text, LEN, pat, PLEN));
    }
    if (want(sel, 2)) {
        Mark t0 = mark_now();
        report("kmp", t0, kmp(text, LEN, pat, PLEN));
    }
    if (want(sel, 3)) {
        Mark t0 = mark_now();
        report("rabin-karp", t0, rabin_karp(text, LEN, pat, PLEN));
    }
    free(text);
    return 0;
}
