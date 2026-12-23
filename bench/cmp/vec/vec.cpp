// cmp twin of vec.xl.
#include "../../lib/bench/bench.h"
#include <algorithm>
#include <string>
#include <vector>

namespace {

constexpr usize BIG = 20000000;
constexpr usize MID = 10000000;
constexpr usize SUM_PASSES = 5;
constexpr usize REVERSE_PASSES = 11;
constexpr usize CLONE_PASSES = 10;
constexpr usize STRUCTS = 5000000;
constexpr usize FRONT = 30000;
constexpr usize PIECES = 20000000;
constexpr usize POPS = 40000000;

struct Item {
    u64 a;
    u32 b;
    u32 c;
};

std::vector<u64> filled(usize n, u64 seed) {
    Rng r = rng(seed);
    std::vector<u64> v;
    v.reserve(n);
    for (usize i = 0; i < n; i++) v.push_back(rng_next(&r));
    return v;
}

u64 digest(const std::vector<u64> &v) {
    u64 sum = v.size();
    for (usize i = 0; i < v.size(); i += 997) sum += v[i] * (i + 1);
    return sum;
}

} // namespace

int main(int argc, char **argv) {
    u64 sel = selected(argc, argv);
    if (want(sel, 1)) {
        Mark t0 = mark_now();
        std::vector<u64> v;
        for (usize i = 0; i < BIG; i++) v.push_back(i * 3);
        report("push-grow", t0, digest(v));
    }
    if (want(sel, 2)) {
        Mark t0 = mark_now();
        std::vector<u64> v;
        v.reserve(BIG);
        for (usize i = 0; i < BIG; i++) v.push_back(i * 3);
        report("push-reserved", t0, digest(v));
    }
    if (want(sel, 3)) {
        const auto v = filled(BIG, 3);
        Mark t0 = mark_now();
        u64 sum = 0;
        for (usize pass = 0; pass < SUM_PASSES; pass++) {
            for (usize i = 0; i < v.size(); i++) sum += v[i] ^ pass;
        }
        report("index-sum", t0, sum);
    }
    if (want(sel, 4)) {
        auto v = filled(POPS, 4);
        Mark t0 = mark_now();
        u64 sum = 0;
        while (!v.empty()) {
            sum += v.back();
            v.pop_back();
        }
        report("pop-all", t0, sum);
    }
    if (want(sel, 5)) {
        auto v = filled(MID, 5);
        Mark t0 = mark_now();
        for (usize pass = 0; pass < REVERSE_PASSES; pass++) std::reverse(v.begin(), v.end());
        report("reverse", t0, digest(v));
    }
    if (want(sel, 6)) {
        const auto v = filled(MID, 6);
        Mark t0 = mark_now();
        u64 sum = 0;
        for (usize pass = 0; pass < CLONE_PASSES; pass++) {
            const std::vector<u64> c = v;
            keep(c.data());
            sum += c[pass * 1000] + c[c.size() - 1 - pass];
        }
        report("clone", t0, sum);
    }
    if (want(sel, 7)) {
        Mark t0 = mark_now();
        std::vector<Item> v;
        for (u64 x = 0; x < STRUCTS; x++) {
            v.push_back({.a = x * 7, .b = static_cast<u32>(x) ^ 0x5555, .c = static_cast<u32>(x >> 3)});
        }
        u64 sum = 0;
        for (const Item &it : v) sum += it.a + u64{it.b} * 3 + it.c;
        report("struct-vec", t0, sum);
    }
    if (want(sel, 8)) {
        Mark t0 = mark_now();
        std::vector<u64> v;
        for (u64 i = 0; i < FRONT; i++) v.insert(v.begin(), i * 5 + 1);
        report("insert-front", t0, digest(v));
    }
    if (want(sel, 9)) {
        Mark t0 = mark_now();
        std::string s;
        for (usize i = 0; i < PIECES; i++) {
            switch (i % 4) {
            case 0: s += "ab"; break;
            case 1: s += "xyz"; break;
            case 2: s += "hello"; break;
            default: s += 'x'; break;
            }
        }
        u64 count = 0;
        for (char c : s) {
            if (c == 'x') count++;
        }
        report("string-build", t0, count * 1000003 + s.size());
    }
}
