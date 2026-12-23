// cmp twin of hash.xl.
#include "../../lib/bench/bench.h"

#include <array>
#include <bit>
#include <span>
#include <vector>

constexpr usize LEN = 16777216;
constexpr usize WORDS = 4194304;
constexpr usize ROUNDS = 2;

using Bytes = std::span<const u8>;

static std::vector<u8> bytes(usize n) {
    Rng r = rng(21);
    std::vector<u8> v(n);
    for (u8 &x : v) x = static_cast<u8>(rng_next(&r) >> 56);
    return v;
}

static std::vector<u64> words(usize n) {
    Rng r = rng(22);
    std::vector<u64> v(n);
    for (u64 &x : v) x = rng_next(&r);
    return v;
}

static u64 fnv1a(Bytes p) {
    u64 h = 0xcbf29ce484222325;
    for (const u8 b : p) h = (h ^ b) * 0x100000001b3;
    return h;
}

static std::array<u32, 256> crc_table() {
    std::array<u32, 256> t;
    for (u32 i = 0; i < 256; i++) {
        u32 c = i;
        for (int k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >> 1) : c >> 1;
        t[i] = c;
    }
    return t;
}

static u32 crc32(const std::array<u32, 256> &t, Bytes p) {
    u32 c = 0xffffffff;
    for (const u8 b : p) c = t[(c ^ b) & 0xff] ^ (c >> 8);
    return c ^ 0xffffffff;
}

static u32 adler32(Bytes p) {
    u32 a = 1;
    u32 b = 0;
    for (const u8 x : p) {
        a = (a + x) % 65521;
        b = (b + a) % 65521;
    }
    return b << 16 | a;
}

static u64 djb2(Bytes p) {
    u64 h = 5381;
    for (const u8 b : p) h = h * 33 + b;
    return h;
}

constexpr u64 P1 = 0x9e3779b185ebca87;
constexpr u64 P2 = 0xc2b2ae3d27d4eb4f;

static u64 lane(u64 acc, u64 w) { return std::rotl(acc + w * P2, 31) * P1; }

static u64 xx_words(std::span<const u64> p) {
    u64 a = P1 + P2;
    u64 b = P2;
    u64 c = 0;
    u64 d = 0 - P1;
    for (usize i = 0; i < p.size(); i += 4) {
        a = lane(a, p[i]);
        b = lane(b, p[i + 1]);
        c = lane(c, p[i + 2]);
        d = lane(d, p[i + 3]);
    }
    return std::rotl(a, 1) + std::rotl(b, 7) + std::rotl(c, 12) + std::rotl(d, 18);
}

static u64 mix(u64 x) {
    u64 z = x + 0x9e3779b97f4a7c15;
    z = (z ^ (z >> 30)) * 0xbf58476d1ce4e5b9;
    z = (z ^ (z >> 27)) * 0x94d049bb133111eb;
    return z ^ (z >> 31);
}

int main(int argc, char **argv) {
    const u64 sel = selected(argc, argv);
    if (want(sel, 1)) {
        const auto buf = bytes(LEN);
        const Mark t0 = mark_now();
        u64 sum = 0;
        for (usize r = 0; r < ROUNDS; r++) sum ^= fnv1a(Bytes(buf).first(LEN - r));
        report("fnv1a", t0, sum);
    }
    if (want(sel, 2)) {
        const auto buf = bytes(LEN);
        const auto table = crc_table();
        const Mark t0 = mark_now();
        u64 sum = 0;
        for (usize r = 0; r < ROUNDS; r++) sum = sum * 31 + crc32(table, Bytes(buf).first(LEN - r));
        report("crc32", t0, sum);
    }
    if (want(sel, 3)) {
        const auto buf = bytes(LEN);
        const Mark t0 = mark_now();
        u64 sum = 0;
        for (usize r = 0; r < ROUNDS; r++) sum = sum * 31 + adler32(Bytes(buf).first(LEN - r));
        report("adler32", t0, sum);
    }
    if (want(sel, 4)) {
        const auto buf = bytes(LEN);
        const Mark t0 = mark_now();
        u64 sum = 0;
        for (usize r = 0; r < ROUNDS; r++) sum ^= djb2(Bytes(buf).first(LEN - r));
        report("djb2", t0, sum);
    }
    if (want(sel, 5)) {
        const auto w = words(WORDS);
        const Mark t0 = mark_now();
        u64 sum = 0;
        for (usize r = 0; r < ROUNDS * 4; r++) sum = sum * 31 + xx_words(std::span(w).first(WORDS - r * 4));
        report("xxh64-words", t0, sum);
    }
    if (want(sel, 6)) {
        const Mark t0 = mark_now();
        u64 sum = 0;
        for (u64 i = 0; i < LEN * ROUNDS; i++) sum += mix(i);
        report("splitmix64", t0, sum);
    }
}
