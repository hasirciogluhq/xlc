// cmp twin of hashmap.xl.
#include "../../lib/bench/bench.h"

#include <string>
#include <unordered_map>
#include <utility>
#include <vector>

constexpr usize N = 1000000;
constexpr usize LOOKUP_ROUNDS = 3;
constexpr usize ITER_PASSES = 20;
constexpr usize NS = 500000;

using Map = std::unordered_map<u64, u64>;

static std::vector<u64> keys(usize n, u64 seed) {
    Rng r = rng(seed);
    std::vector<u64> k(n);
    for (u64 &x : k) x = rng_next(&r);
    return k;
}

static Map filled(const std::vector<u64> &k) {
    Map m;
    for (usize i = 0; i < k.size(); i++) m[k[i]] = i;
    return m;
}

static std::vector<std::string> names(usize n, usize step) {
    std::vector<std::string> v;
    v.reserve(n);
    for (usize i = 0; i < n; i++) v.push_back("key" + std::to_string(i * step % n));
    return v;
}

int main(int argc, char **argv) {
    const u64 sel = selected(argc, argv);
    if (want(sel, 1)) {
        const auto k = keys(N, 1);
        const Mark t0 = mark_now();
        Map m;
        for (usize i = 0; i < N; i++) m[k[i]] = i;
        report("insert", t0, m.size());
    }
    if (want(sel, 2)) {
        const auto k = keys(N, 2);
        const Map m = filled(k);
        const Mark t0 = mark_now();
        u64 sum = 0;
        for (usize round = 0; round < LOOKUP_ROUNDS; round++) {
            for (const u64 key : k) {
                if (const auto it = m.find(key); it != m.end()) sum += it->second + round;
            }
        }
        report("lookup-hit", t0, sum);
    }
    if (want(sel, 3)) {
        const auto k = keys(N, 3);
        const Map m = filled(k);
        const auto miss = keys(N, 33);
        const Mark t0 = mark_now();
        u64 sum = 0;
        for (usize round = 0; round < LOOKUP_ROUNDS; round++) {
            for (const u64 key : miss) {
                const auto it = m.find(key + round);
                sum += it != m.end() ? it->second : 1;
            }
        }
        report("lookup-miss", t0, sum);
    }
    if (want(sel, 4)) {
        const auto k = keys(N, 4);
        Map m = filled(k);
        const Mark t0 = mark_now();
        u64 sum = 0;
        for (usize i = 0; i < N / 2; i++) {
            if (const auto it = m.find(k[i * 2]); it != m.end()) {
                sum += it->second;
                m.erase(it);
            }
        }
        report("remove", t0, sum + m.size());
    }
    if (want(sel, 5)) {
        const auto k = keys(N, 5);
        const Map m = filled(k);
        const Mark t0 = mark_now();
        u64 sum = 0;
        for (usize pass = 0; pass < ITER_PASSES; pass++) {
            for (const auto &[key, v] : m) sum += (key ^ v) + pass;
        }
        report("iterate", t0, sum);
    }
    if (want(sel, 6)) {
        auto ins = names(NS, 1);
        auto probes = names(NS, 7919);
        const Mark t0 = mark_now();
        std::unordered_map<std::string, u64> m;
        u64 j = 0;
        while (!ins.empty()) {
            m[std::move(ins.back())] = j++;
            ins.pop_back();
        }
        u64 sum = 0;
        while (!probes.empty()) {
            if (const auto it = m.find(probes.back()); it != m.end()) sum += it->second + 1;
            probes.pop_back();
        }
        report("string-keys", t0, sum + m.size());
    }
}
