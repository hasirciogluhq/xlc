// cmp twin of sort10.xl.
#include "../../lib/bench/bench.h"
#include <algorithm>
#include <array>
#include <span>
#include <utility>
#include <vector>

namespace {

constexpr usize N = 1000000;
constexpr usize NS = 10000;

using Slice = std::span<u64>;

std::vector<u64> fill(usize n, u64 seed) {
    Rng r = rng(seed);
    std::vector<u64> v(n);
    for (u64 &x : v) x = rng_next(&r) % 1000000000;
    return v;
}

u64 digest(std::span<const u64> v) {
    u64 sum = 0;
    for (usize i = 0; i < v.size(); i++) {
        if (i > 0 && v[i - 1] > v[i]) return 0;
        sum += v[i] * (i + 1);
    }
    return sum;
}

void bubble_sort(Slice a) {
    for (usize end = a.size(); end > 1; end--) {
        bool swapped = false;
        for (usize i = 1; i < end; i++) {
            if (a[i - 1] > a[i]) {
                std::swap(a[i - 1], a[i]);
                swapped = true;
            }
        }
        if (!swapped) return;
    }
}

void selection_sort(Slice a) {
    for (usize i = 0; i < a.size(); i++) {
        usize m = i;
        for (usize j = i + 1; j < a.size(); j++) {
            if (a[j] < a[m]) m = j;
        }
        std::swap(a[i], a[m]);
    }
}

void insertion_sort(Slice a) {
    for (usize i = 1; i < a.size(); i++) {
        u64 x = a[i];
        usize j = i;
        while (j > 0 && a[j - 1] > x) {
            a[j] = a[j - 1];
            j--;
        }
        a[j] = x;
    }
}

void shell_sort(Slice a) {
    usize h = 1;
    while (h < a.size() / 3) h = h * 3 + 1;
    for (; h >= 1; h /= 3) {
        for (usize i = h; i < a.size(); i++) {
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

void comb_sort(Slice a) {
    usize gap = a.size();
    bool sorted = false;
    while (!sorted) {
        gap = gap * 10 / 13;
        if (gap <= 1) {
            gap = 1;
            sorted = true;
        }
        for (usize i = 0; i < a.size() - gap; i++) {
            if (a[i] > a[i + gap]) {
                std::swap(a[i], a[i + gap]);
                sorted = false;
            }
        }
    }
}

void quick_sort(Slice a) {
    if (a.size() < 16) {
        insertion_sort(a);
        return;
    }
    u64 &first = a.front();
    u64 &middle = a[a.size() / 2];
    u64 &last = a.back();
    if (middle < first) std::swap(middle, first);
    if (last < first) std::swap(last, first);
    if (last < middle) std::swap(last, middle);
    const u64 pivot = middle;
    usize i = 0;
    usize j = a.size() - 1;
    for (;;) {
        while (a[i] < pivot) i++;
        while (a[j] > pivot) j--;
        if (i >= j) break;
        std::swap(a[i], a[j]);
        i++;
        j--;
    }
    quick_sort(a.first(j + 1));
    quick_sort(a.subspan(j + 1));
}

/// Sorts `a` with `t`, of the same length, as the buffer.
void merge_sort(Slice a, Slice t) {
    if (a.size() < 2) return;
    const usize mid = a.size() / 2;
    merge_sort(a.first(mid), t.first(mid));
    merge_sort(a.subspan(mid), t.subspan(mid));
    usize i = 0, j = mid, k = 0;
    while (i < mid && j < a.size()) {
        if (a[j] < a[i]) {
            t[k++] = a[j++];
        } else {
            t[k++] = a[i++];
        }
    }
    while (i < mid) t[k++] = a[i++];
    while (j < a.size()) t[k++] = a[j++];
    std::copy(t.begin(), t.end(), a.begin());
}

void sift_down(Slice a, usize root) {
    while (root * 2 + 1 < a.size()) {
        usize child = root * 2 + 1;
        if (child + 1 < a.size() && a[child] < a[child + 1]) child++;
        if (a[root] >= a[child]) return;
        std::swap(a[root], a[child]);
        root = child;
    }
}

void heap_sort(Slice a) {
    for (usize i = a.size() / 2; i > 0; i--) sift_down(a, i - 1);
    for (usize end = a.size(); end > 1;) {
        end--;
        std::swap(a[0], a[end]);
        sift_down(a.first(end), 0);
    }
}

/// Four passes of eight bits, so the result ends in `a`.
void radix_sort(Slice a, Slice t) {
    Slice src = a;
    Slice dst = t;
    for (unsigned shift = 0; shift < 32; shift += 8) {
        auto digit = [shift](u64 x) { return (x >> shift) & 0xff; };
        std::array<usize, 256> next{};
        for (u64 x : src) next[digit(x)]++;
        usize pos = 0;
        for (usize &c : next) pos += std::exchange(c, pos);
        for (u64 x : src) dst[next[digit(x)]++] = x;
        std::swap(src, dst);
    }
}

/// One case: `sort` over n values of `seed`.
template <typename Sort>
void run(const char *name, usize n, u64 seed, Sort sort) {
    auto v = fill(n, seed);
    Mark t0 = mark_now();
    sort(v);
    report(name, t0, digest(v));
}

/// One case of a sort that needs a buffer.
template <typename Sort>
void run_buffered(const char *name, usize n, u64 seed, Sort sort) {
    auto v = fill(n, seed);
    auto buf = fill(n, seed * 10);
    Mark t0 = mark_now();
    sort(v, buf);
    report(name, t0, digest(v));
}

} // namespace

int main(int argc, char **argv) {
    u64 sel = selected(argc, argv);
    if (want(sel, 1)) run("bubble", NS, 1, bubble_sort);
    if (want(sel, 2)) run("selection", NS, 2, selection_sort);
    if (want(sel, 3)) run("insertion", NS, 3, insertion_sort);
    if (want(sel, 4)) run("shell", N, 4, shell_sort);
    if (want(sel, 5)) run("comb", N, 5, comb_sort);
    if (want(sel, 6)) run("quick", N, 6, quick_sort);
    if (want(sel, 7)) run_buffered("merge", N, 7, merge_sort);
    if (want(sel, 8)) run("heap", N, 8, heap_sort);
    if (want(sel, 9)) run_buffered("radix", N, 9, radix_sort);
    if (want(sel, 10)) run("std-sort", N, 10, [](std::vector<u64> &v) { std::sort(v.begin(), v.end()); });
}
