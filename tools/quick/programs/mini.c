// The C twin of mini.xl: the same work, written the plain way, with the same checksums.
#include "../../../bench/lib/bench/bench.h"

#define NOINLINE __attribute__((noinline))
enum { GRID = 400 };

NOINLINE static u64 fib(u64 n) { return n < 2 ? n : fib(n - 1) + fib(n - 2); }

// A growable array, as C has none.
typedef struct {
    u64 *p;
    usize len, cap;
} Vec;

static void push(Vec *v, u64 x) {
    if (v->len == v->cap) {
        v->cap = v->cap ? v->cap * 2 : 4;
        v->p = realloc(v->p, v->cap * sizeof *v->p);
        if (!v->p) abort();
    }
    v->p[v->len++] = x;
}

NOINLINE static u64 sieve(usize n) {
    u8 *v = alloc(n);
    for (usize i = 0; i < n; i++) v[i] = 1;
    u64 c = 0;
    for (usize i = 2; i < n; i++) {
        if (v[i] == 0) continue;
        c++;
        for (usize j = i * i; j < n; j += i) v[j] = 0;
    }
    free(v);
    return c;
}

NOINLINE static void quick(u64 *a, i64 lo, i64 hi) {
    if (lo >= hi) return;
    u64 p = a[(lo + hi) / 2];
    i64 i = lo, j = hi;
    while (i <= j) {
        while (a[i] < p) i++;
        while (a[j] > p) j--;
        if (i <= j) {
            u64 t = a[i];
            a[i++] = a[j];
            a[j--] = t;
        }
    }
    quick(a, lo, j);
    quick(a, i, hi);
}

NOINLINE static void insertion(u64 *a, usize n) {
    for (usize i = 1; i < n; i++) {
        u64 x = a[i];
        usize j = i;
        while (j > 0 && a[j - 1] > x) {
            a[j] = a[j - 1];
            j--;
        }
        a[j] = x;
    }
}

NOINLINE static void matmul(const f64 *a, const f64 *b, f64 *c, usize n) {
    for (usize i = 0; i < n; i++)
        for (usize j = 0; j < n; j++) {
            f64 s = 0;
            for (usize k = 0; k < n; k++) s += a[i * n + k] * b[k * n + j];
            c[i * n + j] = s;
        }
}

NOINLINE static u64 collatz(u64 n) {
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

NOINLINE static u64 widths(u64 n) {
    u8 a = 1;
    u32 d = 9;
    u64 sum = 0;
    for (u64 i = 1; i < n; i++) {
        a = (u8)(a * 5 + (u8)i);
        int16_t b = (int16_t)((i32)i % 4001 - 2000);
        i32 c = (i32)b * 3 / 7;
        d ^= (u32)i << (i % 13);
        sum += (u64)a + (u64)(c + 5000) + d % (i % 97 + 1) + i / 1000;
    }
    return sum;
}

// A plain hash map: open addressing, linear probing, at most half full. Key 0 has a slot of its own.
typedef struct {
    u64 *keys, *values;
    usize cap, len;
    bool has_zero;
    u64 zero;
} Map;

static usize slot(const Map *m, u64 key) {
    u64 h = key * 0x9e3779b97f4a7c15u;
    usize i = (h ^ (h >> 32)) & (m->cap - 1);
    while (m->keys[i] != 0 && m->keys[i] != key) i = (i + 1) & (m->cap - 1);
    return i;
}

static void put(Map *m, u64 key, u64 value) {
    if (key == 0) {
        m->has_zero = true;
        m->zero = value;
        return;
    }
    if (m->len * 2 >= m->cap) {
        Map old = *m;
        m->cap = old.cap ? old.cap * 2 : 16;
        m->keys = calloc(m->cap, sizeof(u64));
        m->values = alloc(m->cap * sizeof(u64));
        if (!m->keys) abort();
        for (usize i = 0; i < old.cap; i++)
            if (old.keys[i] != 0) {
                usize to = slot(m, old.keys[i]);
                m->keys[to] = old.keys[i];
                m->values[to] = old.values[i];
            }
        free(old.keys);
        free(old.values);
    }
    usize i = slot(m, key);
    if (m->keys[i] == 0) m->len++;
    m->keys[i] = key;
    m->values[i] = value;
}

static const u64 *get(const Map *m, u64 key) {
    if (key == 0) return m->has_zero ? &m->zero : NULL;
    usize i = slot(m, key);
    return m->keys[i] == 0 ? NULL : &m->values[i];
}

NOINLINE static u64 *filled(usize n) {
    Rng r = rng(7);
    u64 *v = alloc(n * sizeof *v);
    for (usize i = 0; i < n; i++) v[i] = rng_next(&r);
    return v;
}

NOINLINE static u64 digest(const u64 *v, usize n) {
    u64 h = 14695981039346656037u;
    for (usize i = 0; i < n; i++) h = (h ^ v[i]) * 1099511628211u;
    return h;
}

// Values 0 to n - 1, n at most 256.
static u8 *letters(usize count, u64 n) {
    Rng r = rng(11);
    u8 *v = alloc(count);
    for (usize i = 0; i < count; i++) v[i] = (u8)((rng_next(&r) >> 40) % n);
    return v;
}

NOINLINE static u64 occurrences(const u8 *s, usize n, const u8 *p, usize m) {
    u64 count = 0;
    for (usize i = 0; i < n - m + 1; i++) {
        usize j = 0;
        while (j < m && s[i + j] == p[j]) j++;
        if (j == m) count += i;
    }
    return count;
}

NOINLINE static u32 crc32(const u32 *t, const u8 *p, usize n) {
    u32 c = 0xffffffff;
    for (usize i = 0; i < n; i++) c = t[(c ^ p[i]) & 0xff] ^ (c >> 8);
    return c ^ 0xffffffff;
}

NOINLINE static u64 lcs(const u8 *a, const u8 *b, u32 *row, usize n) {
    for (usize i = 0; i < n; i++) {
        u32 diagonal = 0;
        for (usize j = 0; j < n; j++) {
            u32 up = row[j + 1];
            if (a[i] == b[j]) row[j + 1] = diagonal + 1;
            else if (row[j] > up) row[j + 1] = row[j];
            diagonal = up;
        }
    }
    return row[n];
}

// Steps from the corner over the cells whose wall is not 0; the sum of the distances.
NOINLINE static u64 bfs(const u8 *wall, u32 *dist, u32 *queue) {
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
                queue[tail++] = (u32)to;
            }
        }
    }
    return sum;
}

NOINLINE static u64 lookups(const u64 *v, usize n, u64 probes) {
    u64 sum = 0;
    for (u64 i = 0; i < probes; i++) {
        u64 key = i * 7919 % 300000;
        usize lo = 0, hi = n;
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
static u32 *ring(usize n) {
    Rng r = rng(13);
    u32 *v = alloc(n * sizeof *v);
    for (usize i = 0; i < n; i++) v[i] = (u32)i;
    for (usize i = n - 1; i > 0; i--) {
        usize j = (rng_next(&r) >> 20) % i;
        u32 t = v[i];
        v[i] = v[j];
        v[j] = t;
    }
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
        u64 *v = filled(150000);
        Mark t = mark_now();
        quick(v, 0, 149999);
        report("sort/quick", t, digest(v, 150000));
        free(v);
    }
    if (want(only, 4)) {
        u64 *v = filled(5000);
        Mark t = mark_now();
        insertion(v, 5000);
        report("sort/insertion", t, digest(v, 5000));
        free(v);
    }
    if (want(only, 5)) {
        usize n = 150;
        f64 *a = alloc(n * n * sizeof *a), *b = alloc(n * n * sizeof *b), *c = alloc(n * n * sizeof *c);
        for (usize i = 0; i < n * n; i++) {
            a[i] = (f64)(i % 1000);
            b[i] = (f64)(i % 7);
            c[i] = 0;
        }
        Mark t = mark_now();
        matmul(a, b, c, n);
        report("numeric/matmul", t, (u64)c[500]);
        free(a);
        free(b);
        free(c);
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
        Map m = {0};
        for (u64 i = 0; i < 60000; i++) put(&m, i * 7919, i);
        u64 sum = 0;
        for (u64 i = 0; i < 120000; i++) {
            const u64 *g = get(&m, i * 7919);
            if (g) sum += *g;
        }
        report("hashmap/put-get", t, sum);
        free(m.keys);
        free(m.values);
    }
    if (want(only, 9)) {
        Mark t = mark_now();
        Vec w = {0};
        for (u64 i = 0; i < 1000000; i++) push(&w, i * 3);
        u64 *q = alloc(w.len * sizeof *q);
        keep(w.p);
        memcpy(q, w.p, w.len * sizeof *q);
        report("vec/push-clone", t, digest(q, w.len));
        free(q);
        free(w.p);
    }
    if (want(only, 10)) {
        Mark t = mark_now();
        char *s = NULL;
        usize len = 0, cap = 0;
        for (int i = 0; i < 500000; i++) {
            if (len + 2 > cap) {
                cap = cap ? cap * 2 : 16;
                s = realloc(s, cap);
                if (!s) abort();
            }
            memcpy(s + len, "ab", 2);
            len += 2;
            keep(s);
        }
        report("strings/append", t, len);
        free(s);
    }
    if (want(only, 11)) {
        u8 *v = letters(1000000, 4), *p = letters(6, 4);
        Mark t = mark_now();
        report("strings/search", t, occurrences(v, 1000000, p, 6));
        free(v);
        free(p);
    }
    if (want(only, 12)) {
        u8 *v = letters(1000000, 256);
        u32 tab[256];
        for (u32 i = 0; i < 256; i++) {
            u32 c = i;
            for (int k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >> 1) : c >> 1;
            tab[i] = c;
        }
        Mark t = mark_now();
        report("hash/crc32", t, crc32(tab, v, 1000000));
        free(v);
    }
    if (want(only, 13)) {
        u8 *v = letters(3000, 4);
        u32 *row = calloc(1501, sizeof *row);
        if (!row) abort();
        Mark t = mark_now();
        report("dp/lcs", t, lcs(v, v + 1500, row, 1500));
        free(v);
        free(row);
    }
    if (want(only, 14)) {
        usize n = GRID * GRID;
        u8 *wall = letters(n, 8);
        u32 *dist = alloc(n * sizeof *dist), *queue = alloc(n * sizeof *queue);
        memset(dist, 0, n * sizeof *dist);
        memset(queue, 0, n * sizeof *queue);
        Mark t = mark_now();
        report("graph/bfs", t, bfs(wall, dist, queue));
        free(wall);
        free(dist);
        free(queue);
    }
    if (want(only, 15)) {
        u64 *v = alloc(100000 * sizeof *v);
        for (u64 i = 0; i < 100000; i++) v[i] = i * 3;
        Mark t = mark_now();
        report("search/binary", t, lookups(v, 100000, 150000));
        free(v);
    }
    if (want(only, 16)) {
        u32 *v = ring(65536);
        Mark t = mark_now();
        u32 at = 0;
        u64 sum = 0;
        for (int i = 0; i < 1000000; i++) {
            at = v[at];
            sum += at;
        }
        report("memory/chase", t, sum);
        free(v);
    }
    return 0;
}
