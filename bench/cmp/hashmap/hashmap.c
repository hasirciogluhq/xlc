// cmp twin of hashmap.xl. C has no hash map: two plain ones, open addressing with linear probing,
// at most 3/4 full, growing by doubling.
#include "../../lib/bench/bench.h"

#define N ((usize)1000000)
#define LOOKUP_ROUNDS ((usize)3)
#define ITER_PASSES ((usize)20)
#define NS ((usize)500000)

static void *zeroed(usize n, usize size) {
    void *p = calloc(n, size);
    if (!p) abort();
    return p;
}

static u64 mix(u64 x) {
    x = (x ^ (x >> 30)) * 0xbf58476d1ce4e5b9;
    x = (x ^ (x >> 27)) * 0x94d049bb133111eb;
    return x ^ (x >> 31);
}

/// u64 to u64.
typedef struct {
    u64 key;
    u64 val;
} Slot;

typedef struct {
    Slot *slots;
    u8 *used;
    usize cap; // 0 or a power of two
    usize len;
} Map;

/// The slot of key, or the free slot where it goes.
static usize map_slot(const Map *m, u64 key) {
    usize mask = m->cap - 1;
    usize i = mix(key) & mask;
    while (m->used[i] && m->slots[i].key != key) i = (i + 1) & mask;
    return i;
}

static void map_grow(Map *m) {
    Map old = *m;
    m->cap = old.cap ? old.cap * 2 : 8;
    m->slots = alloc(m->cap * sizeof *m->slots);
    m->used = zeroed(m->cap, 1);
    for (usize i = 0; i < old.cap; i++) {
        if (!old.used[i]) continue;
        usize j = map_slot(m, old.slots[i].key);
        m->used[j] = 1;
        m->slots[j] = old.slots[i];
    }
    free(old.slots);
    free(old.used);
}

static void map_insert(Map *m, u64 key, u64 val) {
    if ((m->len + 1) * 4 > m->cap * 3) map_grow(m);
    usize i = map_slot(m, key);
    if (!m->used[i]) {
        m->used[i] = 1;
        m->slots[i].key = key;
        m->len++;
    }
    m->slots[i].val = val;
}

static const u64 *map_get(const Map *m, u64 key) {
    if (m->len == 0) return NULL;
    usize i = map_slot(m, key);
    return m->used[i] ? &m->slots[i].val : NULL;
}

/// Removes key and gives its value; the entries after it move back, so no tombstone stays.
static bool map_remove(Map *m, u64 key, u64 *val) {
    if (m->len == 0) return false;
    usize hole = map_slot(m, key);
    if (!m->used[hole]) return false;
    *val = m->slots[hole].val;
    usize mask = m->cap - 1;
    for (usize i = (hole + 1) & mask; m->used[i]; i = (i + 1) & mask) {
        usize home = mix(m->slots[i].key) & mask;
        if (((i - home) & mask) >= ((i - hole) & mask)) {
            m->slots[hole] = m->slots[i];
            hole = i;
        }
    }
    m->used[hole] = 0;
    m->len--;
    return true;
}

static void map_free(Map *m) {
    free(m->slots);
    free(m->used);
}

/// String to u64. The map owns its keys; a slot without a key is free.
typedef struct {
    char *key;
    u64 hash;
    u64 val;
} StrSlot;

typedef struct {
    StrSlot *slots;
    usize cap;
    usize len;
} StrMap;

static u64 str_hash(const char *s) {
    u64 h = 0xcbf29ce484222325;
    for (; *s; s++) h = (h ^ (u8)*s) * 0x100000001b3;
    return mix(h);
}

static usize str_slot(const StrMap *m, const char *key, u64 hash) {
    usize mask = m->cap - 1;
    usize i = hash & mask;
    while (m->slots[i].key && (m->slots[i].hash != hash || strcmp(m->slots[i].key, key) != 0)) i = (i + 1) & mask;
    return i;
}

static void str_grow(StrMap *m) {
    StrMap old = *m;
    m->cap = old.cap ? old.cap * 2 : 8;
    m->slots = zeroed(m->cap, sizeof *m->slots);
    for (usize i = 0; i < old.cap; i++) {
        if (old.slots[i].key) m->slots[str_slot(m, old.slots[i].key, old.slots[i].hash)] = old.slots[i];
    }
    free(old.slots);
}

/// Takes key.
static void str_insert(StrMap *m, char *key, u64 val) {
    if ((m->len + 1) * 4 > m->cap * 3) str_grow(m);
    u64 hash = str_hash(key);
    StrSlot *s = &m->slots[str_slot(m, key, hash)];
    if (s->key) {
        free(key);
    } else {
        s->key = key;
        s->hash = hash;
        m->len++;
    }
    s->val = val;
}

static const u64 *str_get(const StrMap *m, const char *key) {
    if (m->len == 0) return NULL;
    const StrSlot *s = &m->slots[str_slot(m, key, str_hash(key))];
    return s->key ? &s->val : NULL;
}

static void str_free(StrMap *m) {
    for (usize i = 0; i < m->cap; i++) free(m->slots[i].key);
    free(m->slots);
}

static u64 *keys(usize n, u64 seed) {
    Rng r = rng(seed);
    u64 *k = alloc(n * sizeof *k);
    for (usize i = 0; i < n; i++) k[i] = rng_next(&r);
    return k;
}

static Map filled(const u64 *k, usize n) {
    Map m = {0};
    for (usize i = 0; i < n; i++) map_insert(&m, k[i], i);
    return m;
}

static char **names(usize n, usize step) {
    char **v = alloc(n * sizeof *v);
    for (usize i = 0; i < n; i++) {
        char buf[32];
        int len = snprintf(buf, sizeof buf, "key%zu", i * step % n);
        v[i] = alloc((usize)len + 1);
        memcpy(v[i], buf, (usize)len + 1);
    }
    return v;
}

int main(int argc, char **argv) {
    u64 sel = selected(argc, argv);
    if (want(sel, 1)) {
        u64 *k = keys(N, 1);
        Mark t0 = mark_now();
        Map m = {0};
        for (usize i = 0; i < N; i++) map_insert(&m, k[i], i);
        keep(m.slots);
        report("insert", t0, m.len);
        map_free(&m);
        free(k);
    }
    if (want(sel, 2)) {
        u64 *k = keys(N, 2);
        Map m = filled(k, N);
        Mark t0 = mark_now();
        u64 sum = 0;
        for (usize round = 0; round < LOOKUP_ROUNDS; round++) {
            for (usize i = 0; i < N; i++) {
                const u64 *v = map_get(&m, k[i]);
                if (v) sum += *v + round;
            }
        }
        report("lookup-hit", t0, sum);
        map_free(&m);
        free(k);
    }
    if (want(sel, 3)) {
        u64 *k = keys(N, 3);
        Map m = filled(k, N);
        u64 *miss = keys(N, 33);
        Mark t0 = mark_now();
        u64 sum = 0;
        for (usize round = 0; round < LOOKUP_ROUNDS; round++) {
            for (usize i = 0; i < N; i++) {
                const u64 *v = map_get(&m, miss[i] + round);
                sum += v ? *v : 1;
            }
        }
        report("lookup-miss", t0, sum);
        free(miss);
        map_free(&m);
        free(k);
    }
    if (want(sel, 4)) {
        u64 *k = keys(N, 4);
        Map m = filled(k, N);
        Mark t0 = mark_now();
        u64 sum = 0;
        for (usize i = 0; i < N / 2; i++) {
            u64 v;
            if (map_remove(&m, k[i * 2], &v)) sum += v;
        }
        report("remove", t0, sum + m.len);
        map_free(&m);
        free(k);
    }
    if (want(sel, 5)) {
        u64 *k = keys(N, 5);
        Map m = filled(k, N);
        Mark t0 = mark_now();
        u64 sum = 0;
        for (usize pass = 0; pass < ITER_PASSES; pass++) {
            for (usize i = 0; i < m.cap; i++) {
                if (m.used[i]) sum += (m.slots[i].key ^ m.slots[i].val) + pass;
            }
        }
        report("iterate", t0, sum);
        map_free(&m);
        free(k);
    }
    if (want(sel, 6)) {
        char **ins = names(NS, 1);
        char **probes = names(NS, 7919);
        Mark t0 = mark_now();
        StrMap m = {0};
        u64 j = 0;
        for (usize i = NS; i > 0; i--) str_insert(&m, ins[i - 1], j++);
        u64 sum = 0;
        for (usize i = NS; i > 0; i--) {
            const u64 *v = str_get(&m, probes[i - 1]);
            if (v) sum += *v + 1;
            free(probes[i - 1]);
        }
        report("string-keys", t0, sum + m.len);
        str_free(&m);
        free(probes);
        free(ins);
    }
    return 0;
}
