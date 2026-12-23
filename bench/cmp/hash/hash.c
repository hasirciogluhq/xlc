// cmp twin of hash.xl.
#include "../../lib/bench/bench.h"

#define LEN ((usize)16777216)
#define WORDS ((usize)4194304)
#define ROUNDS ((usize)2)

static u8 *bytes(usize n) {
    Rng r = rng(21);
    u8 *v = alloc(n);
    for (usize i = 0; i < n; i++) v[i] = (u8)(rng_next(&r) >> 56);
    return v;
}

static u64 *words(usize n) {
    Rng r = rng(22);
    u64 *v = alloc(n * sizeof *v);
    for (usize i = 0; i < n; i++) v[i] = rng_next(&r);
    return v;
}

static u64 fnv1a(const u8 *p, usize n) {
    u64 h = 0xcbf29ce484222325;
    for (usize i = 0; i < n; i++) h = (h ^ p[i]) * 0x100000001b3;
    return h;
}

static void crc_table(u32 t[256]) {
    for (u32 i = 0; i < 256; i++) {
        u32 c = i;
        for (int k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >> 1) : c >> 1;
        t[i] = c;
    }
}

static u32 crc32(const u32 *t, const u8 *p, usize n) {
    u32 c = 0xffffffff;
    for (usize i = 0; i < n; i++) c = t[(c ^ p[i]) & 0xff] ^ (c >> 8);
    return c ^ 0xffffffff;
}

static u32 adler32(const u8 *p, usize n) {
    u32 a = 1;
    u32 b = 0;
    for (usize i = 0; i < n; i++) {
        a = (a + p[i]) % 65521;
        b = (b + a) % 65521;
    }
    return b << 16 | a;
}

static u64 djb2(const u8 *p, usize n) {
    u64 h = 5381;
    for (usize i = 0; i < n; i++) h = h * 33 + p[i];
    return h;
}

#define P1 0x9e3779b185ebca87u
#define P2 0xc2b2ae3d27d4eb4fu

static u64 rotl(u64 x, int k) { return x << k | x >> (64 - k); }

static u64 lane(u64 acc, u64 w) { return rotl(acc + w * P2, 31) * P1; }

static u64 xx_words(const u64 *p, usize n) {
    u64 a = P1 + P2;
    u64 b = P2;
    u64 c = 0;
    u64 d = 0 - P1;
    for (usize i = 0; i < n; i += 4) {
        a = lane(a, p[i]);
        b = lane(b, p[i + 1]);
        c = lane(c, p[i + 2]);
        d = lane(d, p[i + 3]);
    }
    return rotl(a, 1) + rotl(b, 7) + rotl(c, 12) + rotl(d, 18);
}

static u64 mix(u64 x) {
    u64 z = x + 0x9e3779b97f4a7c15;
    z = (z ^ (z >> 30)) * 0xbf58476d1ce4e5b9;
    z = (z ^ (z >> 27)) * 0x94d049bb133111eb;
    return z ^ (z >> 31);
}

int main(int argc, char **argv) {
    u64 sel = selected(argc, argv);
    if (want(sel, 1)) {
        u8 *buf = bytes(LEN);
        Mark t0 = mark_now();
        u64 sum = 0;
        for (usize r = 0; r < ROUNDS; r++) sum ^= fnv1a(buf, LEN - r);
        report("fnv1a", t0, sum);
        free(buf);
    }
    if (want(sel, 2)) {
        u8 *buf = bytes(LEN);
        u32 table[256];
        crc_table(table);
        Mark t0 = mark_now();
        u64 sum = 0;
        for (usize r = 0; r < ROUNDS; r++) sum = sum * 31 + crc32(table, buf, LEN - r);
        report("crc32", t0, sum);
        free(buf);
    }
    if (want(sel, 3)) {
        u8 *buf = bytes(LEN);
        Mark t0 = mark_now();
        u64 sum = 0;
        for (usize r = 0; r < ROUNDS; r++) sum = sum * 31 + adler32(buf, LEN - r);
        report("adler32", t0, sum);
        free(buf);
    }
    if (want(sel, 4)) {
        u8 *buf = bytes(LEN);
        Mark t0 = mark_now();
        u64 sum = 0;
        for (usize r = 0; r < ROUNDS; r++) sum ^= djb2(buf, LEN - r);
        report("djb2", t0, sum);
        free(buf);
    }
    if (want(sel, 5)) {
        u64 *w = words(WORDS);
        Mark t0 = mark_now();
        u64 sum = 0;
        for (usize r = 0; r < ROUNDS * 4; r++) sum = sum * 31 + xx_words(w, WORDS - r * 4);
        report("xxh64-words", t0, sum);
        free(w);
    }
    if (want(sel, 6)) {
        Mark t0 = mark_now();
        u64 sum = 0;
        for (u64 i = 0; i < LEN * ROUNDS; i++) sum += mix(i);
        report("splitmix64", t0, sum);
    }
    return 0;
}
