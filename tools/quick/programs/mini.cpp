// The C++ twin of mini.xl: the same work, written the plain way, with the same checksums.
#include "../../../bench/lib/bench/bench.h"

#include <span>
#include <string>
#include <unordered_map>
#include <utility>
#include <vector>

constexpr usize GRID = 400;

[[gnu::noinline]] static u64 fib(u64 n) { return n < 2 ? n : fib(n - 1) + fib(n - 2); }

[[gnu::noinline]] static u64 sieve(usize n) {
    std::vector<u8> v;
    v.reserve(n);
    for (usize i = 0; i < n; i++) v.push_back(1);
    u64 c = 0;
    for (usize i = 2; i < n; i++) {
        if (v[i] == 0) continue;
        c++;
        for (usize j = i * i; j < n; j += i) v[j] = 0;
    }
    return c;
}

[[gnu::noinline]] static void quick(std::span<u64> a, i64 lo, i64 hi) {
    if (lo >= hi) return;
    u64 p = a[(lo + hi) / 2];
    i64 i = lo, j = hi;
    while (i <= j) {
        while (a[i] < p) i++;
        while (a[j] > p) j--;
        if (i <= j) std::swap(a[i++], a[j--]);
    }
    quick(a, lo, j);
    quick(a, i, hi);
}

[[gnu::noinline]] static void insertion(std::span<u64> a) {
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

[[gnu::noinline]] static void matmul(const std::vector<f64> &a, const std::vector<f64> &b, std::vector<f64> &c, usize n) {
    for (usize i = 0; i < n; i++)
        for (usize j = 0; j < n; j++) {
            f64 s = 0;
            for (usize k = 0; k < n; k++) s += a[i * n + k] * b[k * n + j];
            c[i * n + j] = s;
        }
}

[[gnu::noinline]] static u64 collatz(u64 n) {
    u64 best = 0;
    for (u64 i = 1; i < n; i++) {
        u64 x = i, s = 0;
        while (x != 1) {
            x = x % 2 == 0 ? x / 2 : x * 3 + 1;
            s++;
        }
        if (s > best) best = s;
    }
    return best;
}

[[gnu::noinline]] static u64 widths(u64 n) {
    u8 a = 1;
    u32 d = 9;
    u64 sum = 0;
    for (u64 i = 1; i < n; i++) {
        a = static_cast<u8>(a * 5 + static_cast<u8>(i));
        auto b = static_cast<int16_t>(static_cast<i32>(i) % 4001 - 2000);
        i32 c = i32{b} * 3 / 7;
        d ^= static_cast<u32>(i) << (i % 13);
        sum += u64{a} + static_cast<u64>(c + 5000) + d % (i % 97 + 1) + i / 1000;
    }
    return sum;
}

static std::vector<u64> filled(usize n) {
    Rng r = rng(7);
    std::vector<u64> v;
    for (usize i = 0; i < n; i++) v.push_back(rng_next(&r));
    return v;
}

[[gnu::noinline]] static u64 digest(std::span<const u64> v) {
    u64 h = 14695981039346656037u;
    for (u64 x : v) h = (h ^ x) * 1099511628211u;
    return h;
}

// Values 0 to n - 1, n at most 256.
static std::vector<u8> letters(usize count, u64 n) {
    Rng r = rng(11);
    std::vector<u8> v;
    for (usize i = 0; i < count; i++) v.push_back(static_cast<u8>((rng_next(&r) >> 40) % n));
    return v;
}

[[gnu::noinline]] static u64 occurrences(std::span<const u8> s, std::span<const u8> p) {
    u64 count = 0;
    for (usize i = 0; i < s.size() - p.size() + 1; i++) {
        usize j = 0;
        while (j < p.size() && s[i + j] == p[j]) j++;
        if (j == p.size()) count += i;
    }
    return count;
}

static std::vector<u32> crc_table() {
    std::vector<u32> t;
    for (u32 i = 0; i < 256; i++) {
        u32 c = i;
        for (int k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >> 1) : c >> 1;
        t.push_back(c);
    }
    return t;
}

[[gnu::noinline]] static u32 crc32(const std::vector<u32> &t, std::span<const u8> p) {
    u32 c = 0xffffffff;
    for (u8 b : p) c = t[(c ^ b) & 0xff] ^ (c >> 8);
    return c ^ 0xffffffff;
}

[[gnu::noinline]] static u64 lcs(std::span<const u8> a, std::span<const u8> b, std::vector<u32> &row) {
    for (usize i = 0; i < a.size(); i++) {
        u32 diagonal = 0;
        for (usize j = 0; j < b.size(); j++) {
            u32 up = row[j + 1];
            if (a[i] == b[j]) row[j + 1] = diagonal + 1;
            else if (row[j] > up) row[j + 1] = row[j];
            diagonal = up;
        }
    }
    return row[b.size()];
}

// Steps from the corner over the cells whose wall is not 0; the sum of the distances.
[[gnu::noinline]] static u64 bfs(std::span<const u8> wall, std::vector<u32> &dist, std::vector<u32> &queue) {
    usize head = 0, tail = 1;
    u64 sum = 0;
    queue[0] = 0;
    dist[0] = 1;
    while (head < tail) {
        usize at = queue[head++];
        u32 d = dist[at];
        sum += d;
        usize x = at % GRID, y = at / GRID;
        for (int k = 0; k < 4; k++) {
            usize to = at;
            if (k == 0 && x > 0) to = at - 1;
            if (k == 1 && x + 1 < GRID) to = at + 1;
            if (k == 2 && y > 0) to = at - GRID;
            if (k == 3 && y + 1 < GRID) to = at + GRID;
            if (dist[to] == 0 && wall[to] != 0) {
                dist[to] = d + 1;
                queue[tail++] = static_cast<u32>(to);
            }
        }
    }
    return sum;
}

[[gnu::noinline]] static u64 lookups(std::span<const u64> v, u64 probes) {
    u64 sum = 0;
    for (u64 i = 0; i < probes; i++) {
        u64 key = i * 7919 % 300000;
        usize lo = 0, hi = v.size();
        while (lo < hi) {
            usize mid = (lo + hi) / 2;
            if (v[mid] < key) lo = mid + 1;
            else hi = mid;
        }
        sum += lo;
    }
    return sum;
}

// One cycle through all of 0 to n - 1, in random order.
static std::vector<u32> ring(usize n) {
    Rng r = rng(13);
    std::vector<u32> v;
    for (usize i = 0; i < n; i++) v.push_back(static_cast<u32>(i));
    for (usize i = n - 1; i > 0; i--) std::swap(v[i], v[(rng_next(&r) >> 20) % i]);
    return v;
}

int main(int argc, char **argv) {
    u64 only = selected(argc, argv);
    if (want(only, 1)) {
        Mark t = mark_now();
        report("calls/fib", t, fib(30));
    }
    if (want(only, 2)) {
        Mark t = mark_now();
        report("primes/sieve", t, sieve(2000000));
    }
    if (want(only, 3)) {
        auto v = filled(150000);
        Mark t = mark_now();
        quick(v, 0, 149999);
        report("sort/quick", t, digest(v));
    }
    if (want(only, 4)) {
        auto v = filled(5000);
        Mark t = mark_now();
        insertion(v);
        report("sort/insertion", t, digest(v));
    }
    if (want(only, 5)) {
        usize n = 150;
        std::vector<f64> a, b, c;
        for (usize i = 0; i < n * n; i++) {
            a.push_back(static_cast<f64>(i % 1000));
            b.push_back(static_cast<f64>(i % 7));
            c.push_back(0);
        }
        Mark t = mark_now();
        matmul(a, b, c, n);
        report("numeric/matmul", t, static_cast<u64>(c[500]));
    }
    if (want(only, 6)) {
        Mark t = mark_now();
        report("loops/collatz", t, collatz(60000));
    }
    if (want(only, 7)) {
        Mark t = mark_now();
        report("ints/widths", t, widths(2000000));
    }
    if (want(only, 8)) {
        Mark t = mark_now();
        std::unordered_map<u64, u64> m;
        for (u64 i = 0; i < 60000; i++) m.insert_or_assign(i * 7919, i);
        u64 sum = 0;
        for (u64 i = 0; i < 120000; i++)
            if (auto g = m.find(i * 7919); g != m.end()) sum += g->second;
        report("hashmap/put-get", t, sum);
    }
    if (want(only, 9)) {
        Mark t = mark_now();
        std::vector<u64> w;
        for (u64 i = 0; i < 1000000; i++) w.push_back(i * 3);
        keep(w.data());
        std::vector<u64> q = w;
        report("vec/push-clone", t, digest(q));
    }
    if (want(only, 10)) {
        Mark t = mark_now();
        std::string s;
        for (int i = 0; i < 500000; i++) {
            s.append("ab");
            keep(s.data());
        }
        report("strings/append", t, s.size());
    }
    if (want(only, 11)) {
        auto v = letters(1000000, 4), p = letters(6, 4);
        Mark t = mark_now();
        report("strings/search", t, occurrences(v, p));
    }
    if (want(only, 12)) {
        auto v = letters(1000000, 256);
        auto tab = crc_table();
        Mark t = mark_now();
        report("hash/crc32", t, crc32(tab, v));
    }
    if (want(only, 13)) {
        auto v = letters(3000, 4);
        std::vector<u32> row(1501);
        std::span<const u8> all(v);
        Mark t = mark_now();
        report("dp/lcs", t, lcs(all.first(1500), all.subspan(1500), row));
    }
    if (want(only, 14)) {
        auto wall = letters(GRID * GRID, 8);
        std::vector<u32> dist(GRID * GRID), queue(GRID * GRID);
        Mark t = mark_now();
        report("graph/bfs", t, bfs(wall, dist, queue));
    }
    if (want(only, 15)) {
        std::vector<u64> v;
        for (u64 i = 0; i < 100000; i++) v.push_back(i * 3);
        Mark t = mark_now();
        report("search/binary", t, lookups(v, 150000));
    }
    if (want(only, 16)) {
        auto v = ring(65536);
        Mark t = mark_now();
        u32 at = 0;
        u64 sum = 0;
        for (int i = 0; i < 1000000; i++) {
            at = v[at];
            sum += at;
        }
        report("memory/chase", t, sum);
    }
    return 0;
}
