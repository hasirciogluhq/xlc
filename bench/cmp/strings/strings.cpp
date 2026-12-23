// cmp twin of strings.xl.
#include "../../lib/bench/bench.h"
#include <string>
#include <string_view>
#include <vector>

namespace {

constexpr usize LEN = 8388608;
constexpr usize PLEN = 10;

u64 naive(std::string_view t, std::string_view p) {
    u64 sum = 0;
    for (usize i = 0; i < t.size() - p.size() + 1; i++) {
        usize j = 0;
        while (j < p.size() && t[i + j] == p[j]) j++;
        if (j == p.size()) sum += i + 1;
    }
    return sum;
}

u64 kmp(std::string_view t, std::string_view p) {
    const usize m = p.size();
    std::vector<usize> fail(m);
    for (usize i = 1, k = 0; i < m; i++) {
        while (k > 0 && p[i] != p[k]) k = fail[k - 1];
        if (p[i] == p[k]) k++;
        fail[i] = k;
    }
    u64 sum = 0;
    usize q = 0;
    for (usize i = 0; i < t.size(); i++) {
        while (q > 0 && t[i] != p[q]) q = fail[q - 1];
        if (t[i] == p[q]) q++;
        if (q == m) {
            sum += (i + 1 - m) + 1;
            q = fail[q - 1];
        }
    }
    return sum;
}

u64 rabin_karp(std::string_view t, std::string_view p) {
    constexpr u64 base = 257;
    const usize m = p.size();
    auto code = [](char c) { return u64{static_cast<u8>(c)}; };
    u64 top = 1;
    u64 hp = 0;
    u64 ht = 0;
    for (usize i = 0; i < m; i++) {
        hp = hp * base + code(p[i]);
        ht = ht * base + code(t[i]);
        if (i > 0) top *= base;
    }
    u64 sum = 0;
    for (usize i = 0;; i++) {
        if (ht == hp) {
            usize j = 0;
            while (j < m && t[i + j] == p[j]) j++;
            if (j == m) sum += i + 1;
        }
        if (i + m >= t.size()) break;
        ht = (ht - code(t[i]) * top) * base + code(t[i + m]);
    }
    return sum;
}

} // namespace

int main(int argc, char **argv) {
    u64 sel = selected(argc, argv);
    Rng r = rng(61);
    std::string text(LEN, '\0');
    for (char &c : text) c = static_cast<char>('a' + rng_next(&r) % 4);
    const std::string pat = text.substr(LEN / 2, PLEN);

    if (want(sel, 1)) {
        Mark t0 = mark_now();
        report("naive", t0, naive(text, pat));
    }
    if (want(sel, 2)) {
        Mark t0 = mark_now();
        report("kmp", t0, kmp(text, pat));
    }
    if (want(sel, 3)) {
        Mark t0 = mark_now();
        report("rabin-karp", t0, rabin_karp(text, pat));
    }
}
