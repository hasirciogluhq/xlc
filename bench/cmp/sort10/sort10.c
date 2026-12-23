// cmp twin of sort10.xl.
#include "../../lib/bench/bench.h"

enum {
    N = 1000000,
    NS = 10000,
};

static u64 *fill(usize n, u64 seed) {
    Rng r = rng(seed);
    u64 *v = alloc(n * sizeof *v);
    for (usize i = 0; i < n; i++) v[i] = rng_next(&r) % 1000000000;
    return v;
}

static u64 digest(const u64 *v, usize n) {
    u64 sum = 0;
    for (usize i = 0; i < n; i++) {
        if (i > 0 && v[i - 1] > v[i]) return 0;
        sum += v[i] * (i + 1);
    }
    return sum;
}

static inline void swap(u64 *a, usize i, usize j) {
    u64 t = a[i];
    a[i] = a[j];
    a[j] = t;
}

static void bubble(u64 *a, usize n) {
    for (usize end = n; end > 1; end--) {
        bool swapped = false;
        for (usize i = 1; i < end; i++) {
            if (a[i - 1] > a[i]) {
                swap(a, i - 1, i);
                swapped = true;
            }
        }
        if (!swapped) return;
    }
}

static void selection(u64 *a, usize n) {
    for (usize i = 0; i < n; i++) {
        usize m = i;
        for (usize j = i + 1; j < n; j++) {
            if (a[j] < a[m]) m = j;
        }
        swap(a, i, m);
    }
}

static void insertion(u64 *a, usize lo, usize hi) {
    for (usize i = lo + 1; i < hi; i++) {
        u64 x = a[i];
        usize j = i;
        while (j > lo && a[j - 1] > x) {
            a[j] = a[j - 1];
            j--;
        }
        a[j] = x;
    }
}

static void shell(u64 *a, usize n) {
    usize h = 1;
    while (h < n / 3) h = h * 3 + 1;
    for (; h >= 1; h /= 3) {
        for (usize i = h; i < n; i++) {
            u64 x = a[i];
            usize j = i;
            while (j >= h && a[j - h] > x) {
                a[j] = a[j - h];
                j -= h;
            }
            a[j] = x;
        }
    }
}

static void comb(u64 *a, usize n) {
    usize gap = n;
    bool sorted = false;
    while (!sorted) {
        gap = gap * 10 / 13;
        if (gap <= 1) {
            gap = 1;
            sorted = true;
        }
        for (usize i = 0; i < n - gap; i++) {
            if (a[i] > a[i + gap]) {
                swap(a, i, i + gap);
                sorted = false;
            }
        }
    }
}

static void quick(u64 *a, usize lo, usize hi) {
    if (hi - lo < 16) {
        insertion(a, lo, hi);
        return;
    }
    usize mid = lo + (hi - lo) / 2;
    if (a[mid] < a[lo]) swap(a, mid, lo);
    if (a[hi - 1] < a[lo]) swap(a, hi - 1, lo);
    if (a[hi - 1] < a[mid]) swap(a, hi - 1, mid);
    u64 pivot = a[mid];
    usize i = lo;
    usize j = hi - 1;
    for (;;) {
        while (a[i] < pivot) i++;
        while (a[j] > pivot) j--;
        if (i >= j) break;
        swap(a, i, j);
        i++;
        j--;
    }
    quick(a, lo, j + 1);
    quick(a, j + 1, hi);
}

static void merge(u64 *a, u64 *t, usize lo, usize hi) {
    if (hi - lo < 2) return;
    usize mid = lo + (hi - lo) / 2;
    merge(a, t, lo, mid);
    merge(a, t, mid, hi);
    usize i = lo, j = mid, k = lo;
    while (i < mid && j < hi) {
        if (a[j] < a[i]) {
            t[k++] = a[j++];
        } else {
            t[k++] = a[i++];
        }
    }
    while (i < mid) t[k++] = a[i++];
    while (j < hi) t[k++] = a[j++];
    memcpy(a + lo, t + lo, (hi - lo) * sizeof *a);
}

static void sift_down(u64 *a, usize start, usize end) {
    usize root = start;
    while (root * 2 + 1 < end) {
        usize child = root * 2 + 1;
        if (child + 1 < end && a[child] < a[child + 1]) child++;
        if (a[root] >= a[child]) return;
        swap(a, root, child);
        root = child;
    }
}

static void heap(u64 *a, usize n) {
    for (usize i = n / 2; i > 0; i--) sift_down(a, i - 1, n);
    for (usize end = n; end > 1;) {
        end--;
        swap(a, 0, end);
        sift_down(a, 0, end);
    }
}

/// Four passes of eight bits, so the result ends in `a`.
static void radix(u64 *a, u64 *t, usize n) {
    usize cnt[256];
    u64 *src = a;
    u64 *dst = t;
    for (int shift = 0; shift < 32; shift += 8) {
        memset(cnt, 0, sizeof cnt);
        for (usize i = 0; i < n; i++) cnt[(src[i] >> shift) & 0xff]++;
        usize pos = 0;
        for (int i = 0; i < 256; i++) {
            usize c = cnt[i];
            cnt[i] = pos;
            pos += c;
        }
        for (usize i = 0; i < n; i++) dst[cnt[(src[i] >> shift) & 0xff]++] = src[i];
        u64 *old = src;
        src = dst;
        dst = old;
    }
}

static int compare_u64(const void *a, const void *b) {
    u64 x = *(const u64 *)a;
    u64 y = *(const u64 *)b;
    return (x > y) - (x < y);
}

int main(int argc, char **argv) {
    u64 sel = selected(argc, argv);
    if (want(sel, 1)) {
        u64 *v = fill(NS, 1);
        Mark t0 = mark_now();
        bubble(v, NS);
        report("bubble", t0, digest(v, NS));
        free(v);
    }
    if (want(sel, 2)) {
        u64 *v = fill(NS, 2);
        Mark t0 = mark_now();
        selection(v, NS);
        report("selection", t0, digest(v, NS));
        free(v);
    }
    if (want(sel, 3)) {
        u64 *v = fill(NS, 3);
        Mark t0 = mark_now();
        insertion(v, 0, NS);
        report("insertion", t0, digest(v, NS));
        free(v);
    }
    if (want(sel, 4)) {
        u64 *v = fill(N, 4);
        Mark t0 = mark_now();
        shell(v, N);
        report("shell", t0, digest(v, N));
        free(v);
    }
    if (want(sel, 5)) {
        u64 *v = fill(N, 5);
        Mark t0 = mark_now();
        comb(v, N);
        report("comb", t0, digest(v, N));
        free(v);
    }
    if (want(sel, 6)) {
        u64 *v = fill(N, 6);
        Mark t0 = mark_now();
        quick(v, 0, N);
        report("quick", t0, digest(v, N));
        free(v);
    }
    if (want(sel, 7)) {
        u64 *v = fill(N, 7);
        u64 *buf = fill(N, 70);
        Mark t0 = mark_now();
        merge(v, buf, 0, N);
        report("merge", t0, digest(v, N));
        free(v);
        free(buf);
    }
    if (want(sel, 8)) {
        u64 *v = fill(N, 8);
        Mark t0 = mark_now();
        heap(v, N);
        report("heap", t0, digest(v, N));
        free(v);
    }
    if (want(sel, 9)) {
        u64 *v = fill(N, 9);
        u64 *buf = fill(N, 90);
        Mark t0 = mark_now();
        radix(v, buf, N);
        report("radix", t0, digest(v, N));
        free(v);
        free(buf);
    }
    if (want(sel, 10)) {
        u64 *v = fill(N, 10);
        Mark t0 = mark_now();
        qsort(v, N, sizeof *v, compare_u64);
        report("std-sort", t0, digest(v, N));
        free(v);
    }
    return 0;
}
