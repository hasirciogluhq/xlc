// cmp twin of vec.xl.
#include "../../lib/bench/bench.h"

enum {
    BIG = 20000000,
    MID = 10000000,
    SUM_PASSES = 5,
    REVERSE_PASSES = 11,
    CLONE_PASSES = 10,
    STRUCTS = 5000000,
    FRONT = 30000,
    PIECES = 20000000,
    POPS = 40000000,
};

typedef struct {
    u64 a;
    u32 b;
    u32 c;
} Item;

/// Growable arrays; a zeroed one is empty.
typedef struct {
    u64 *data;
    usize len, cap;
} Vec;

typedef struct {
    Item *data;
    usize len, cap;
} ItemVec;

typedef struct {
    char *data;
    usize len, cap;
} Text;

/// `data` with room for at least `need` elements of `size` bytes: the capacity doubles.
static void *grow(void *data, usize *cap, usize need, usize size) {
    usize n = *cap * 2;
    if (n < 4) n = 4;
    if (n < need) n = need;
    void *p = realloc(data, n * size);
    if (!p) abort();
    *cap = n;
    return p;
}

static void vec_reserve(Vec *v, usize more) {
    if (v->cap - v->len < more) v->data = grow(v->data, &v->cap, v->len + more, sizeof *v->data);
}

static inline void vec_push(Vec *v, u64 x) {
    if (v->len == v->cap) vec_reserve(v, 1);
    v->data[v->len++] = x;
}

static inline bool vec_pop(Vec *v, u64 *x) {
    if (v->len == 0) return false;
    *x = v->data[--v->len];
    return true;
}

static void vec_insert(Vec *v, usize at, u64 x) {
    if (v->len == v->cap) vec_reserve(v, 1);
    memmove(v->data + at + 1, v->data + at, (v->len - at) * sizeof *v->data);
    v->data[at] = x;
    v->len++;
}

static void vec_reverse(Vec *v) {
    if (v->len == 0) return;
    for (usize i = 0, j = v->len - 1; i < j; i++, j--) {
        u64 t = v->data[i];
        v->data[i] = v->data[j];
        v->data[j] = t;
    }
}

static Vec vec_clone(const Vec *v) {
    Vec c = {alloc(v->len * sizeof *v->data), v->len, v->len};
    memcpy(c.data, v->data, v->len * sizeof *v->data);
    return c;
}

static inline void items_push(ItemVec *v, Item x) {
    if (v->len == v->cap) v->data = grow(v->data, &v->cap, v->len + 1, sizeof *v->data);
    v->data[v->len++] = x;
}

static inline void text_push(Text *s, char c) {
    if (s->len == s->cap) s->data = grow(s->data, &s->cap, s->len + 1, 1);
    s->data[s->len++] = c;
}

static inline void text_append(Text *s, const char *p) {
    usize n = strlen(p);
    if (s->cap - s->len < n) s->data = grow(s->data, &s->cap, s->len + n, 1);
    memcpy(s->data + s->len, p, n);
    s->len += n;
}

static Vec filled(usize n, u64 seed) {
    Rng r = rng(seed);
    Vec v = {0};
    vec_reserve(&v, n);
    for (usize i = 0; i < n; i++) vec_push(&v, rng_next(&r));
    return v;
}

static u64 digest(const Vec *v) {
    u64 sum = v->len;
    for (usize i = 0; i < v->len; i += 997) sum += v->data[i] * (i + 1);
    return sum;
}

int main(int argc, char **argv) {
    u64 sel = selected(argc, argv);
    if (want(sel, 1)) {
        Mark t0 = mark_now();
        Vec v = {0};
        for (u64 i = 0; i < BIG; i++) vec_push(&v, i * 3);
        report("push-grow", t0, digest(&v));
        free(v.data);
    }
    if (want(sel, 2)) {
        Mark t0 = mark_now();
        Vec v = {0};
        vec_reserve(&v, BIG);
        for (u64 i = 0; i < BIG; i++) vec_push(&v, i * 3);
        report("push-reserved", t0, digest(&v));
        free(v.data);
    }
    if (want(sel, 3)) {
        Vec v = filled(BIG, 3);
        Mark t0 = mark_now();
        u64 sum = 0;
        for (u64 pass = 0; pass < SUM_PASSES; pass++) {
            for (usize i = 0; i < v.len; i++) sum += v.data[i] ^ pass;
        }
        report("index-sum", t0, sum);
        free(v.data);
    }
    if (want(sel, 4)) {
        Vec v = filled(POPS, 4);
        Mark t0 = mark_now();
        u64 sum = 0;
        u64 x;
        while (vec_pop(&v, &x)) sum += x;
        report("pop-all", t0, sum);
        free(v.data);
    }
    if (want(sel, 5)) {
        Vec v = filled(MID, 5);
        Mark t0 = mark_now();
        for (int pass = 0; pass < REVERSE_PASSES; pass++) vec_reverse(&v);
        report("reverse", t0, digest(&v));
        free(v.data);
    }
    if (want(sel, 6)) {
        Vec v = filled(MID, 6);
        Mark t0 = mark_now();
        u64 sum = 0;
        for (usize pass = 0; pass < CLONE_PASSES; pass++) {
            Vec c = vec_clone(&v);
            keep(c.data);
            sum += c.data[pass * 1000] + c.data[c.len - 1 - pass];
            free(c.data);
        }
        report("clone", t0, sum);
        free(v.data);
    }
    if (want(sel, 7)) {
        Mark t0 = mark_now();
        ItemVec v = {0};
        for (u64 x = 0; x < STRUCTS; x++) {
            items_push(&v, (Item){.a = x * 7, .b = (u32)x ^ 0x5555, .c = (u32)(x >> 3)});
        }
        u64 sum = 0;
        for (usize i = 0; i < v.len; i++) {
            const Item *it = &v.data[i];
            sum += it->a + (u64)it->b * 3 + it->c;
        }
        report("struct-vec", t0, sum);
        free(v.data);
    }
    if (want(sel, 8)) {
        Mark t0 = mark_now();
        Vec v = {0};
        for (u64 i = 0; i < FRONT; i++) vec_insert(&v, 0, i * 5 + 1);
        report("insert-front", t0, digest(&v));
        free(v.data);
    }
    if (want(sel, 9)) {
        Mark t0 = mark_now();
        Text s = {0};
        for (int i = 0; i < PIECES; i++) {
            switch (i % 4) {
            case 0: text_append(&s, "ab"); break;
            case 1: text_append(&s, "xyz"); break;
            case 2: text_append(&s, "hello"); break;
            default: text_push(&s, 'x'); break;
            }
        }
        u64 count = 0;
        for (usize i = 0; i < s.len; i++) {
            if (s.data[i] == 'x') count++;
        }
        report("string-build", t0, count * 1000003 + s.len);
        free(s.data);
    }
    return 0;
}
