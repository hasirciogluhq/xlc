// cmp twin of memory.xl.
#include "../../lib/bench/bench.h"

enum {
    WORDS = 8388608,
    BYTES = 67108864,
    COPY_ROUNDS = 20,
    FILL_ROUNDS = 20,
    MOVE_ROUNDS = 20,
    NODES = 1000000,
    NODE_ROUNDS = 4,
    CHASE_N = 16777216,
    CHASE_STEPS = 4000000,
    SIDE = 4096,
    ROW_ROUNDS = 16,
    COL_ROUNDS = 1,
};

typedef struct {
    u64 a, b, c, d;
} Node;

static u64 pattern(usize i) { return (u64)i * 0x9e3779b97f4a7c15u; }

static u8 *bytes(usize n) {
    u8 *p = alloc(n);
    for (usize i = 0; i < n; i++) p[i] = (u8)(pattern(i) >> 56);
    return p;
}

static u64 sample_bytes(const u8 *p, usize n) {
    u64 sum = 0;
    for (usize i = 0; i < n; i += 4099) sum = sum * 31 + p[i];
    return sum;
}

static void copy_case(void) {
    usize size = WORDS * sizeof(u64);
    u64 *src = alloc(size);
    u64 *dst = alloc(size);
    for (usize i = 0; i < WORDS; i++) {
        src[i] = pattern(i);
        dst[i] = i;
    }
    Mark t0 = mark_now();
    u64 sum = 0;
    for (usize r = 0; r < COPY_ROUNDS; r++) {
        src[r] += r;
        memcpy(dst, src, size);
        sum += dst[(r * 1000003) % WORDS];
    }
    sum += sample_bytes((const u8 *)dst, size);
    report("memcpy", t0, sum);
    free(src);
    free(dst);
}

static void fill_case(void) {
    u8 *buf = bytes(BYTES);
    Mark t0 = mark_now();
    u64 sum = 0;
    for (int r = 0; r < FILL_ROUNDS; r++) {
        memset(buf, (u8)(r * 37 + 1), BYTES);
        sum += sample_bytes(buf, BYTES);
    }
    report("memset", t0, sum);
    free(buf);
}

static void move_case(void) {
    u8 *buf = bytes(BYTES);
    Mark t0 = mark_now();
    u64 sum = 0;
    for (usize r = 0; r < MOVE_ROUNDS; r++) {
        usize off = 1 + r % 7;
        if (r % 2 == 0) {
            memmove(buf, buf + off, BYTES - off);
        } else {
            memmove(buf + off, buf, BYTES - off);
        }
        sum += buf[(r * 1000003) % BYTES];
    }
    sum += sample_bytes(buf, BYTES);
    report("memmove", t0, sum);
    free(buf);
}

static void alloc_case(void) {
    Node **ptrs = alloc(NODES * sizeof *ptrs);
    Mark t0 = mark_now();
    u64 sum = 0;
    for (u64 r = 0; r < NODE_ROUNDS; r++) {
        for (u64 x = 0; x < NODES; x++) {
            Node *p = alloc(sizeof *p);
            *p = (Node){.a = x, .b = x * 3, .c = r, .d = x ^ r};
            ptrs[x] = p;
        }
        for (usize i = 0; i < NODES; i++) {
            const Node *p = ptrs[i];
            sum += p->a + p->b * p->c + p->d;
        }
        for (usize i = 0; i < NODES; i++) free(ptrs[i]);
    }
    report("alloc-small", t0, sum);
    free(ptrs);
}

static void chase_case(void) {
    u32 *next = alloc(CHASE_N * sizeof *next);
    for (u32 i = 0; i < CHASE_N; i++) next[i] = i;
    Rng r = rng(5);
    for (usize i = CHASE_N - 1; i > 0; i--) {
        usize j = rng_next(&r) % i;
        u32 t = next[i];
        next[i] = next[j];
        next[j] = t;
    }
    Mark t0 = mark_now();
    u32 k = 0;
    u64 sum = 0;
    for (int i = 0; i < CHASE_STEPS; i++) {
        k = next[k];
        sum += k;
    }
    report("pointer-chase", t0, sum);
    free(next);
}

static u32 *matrix(void) {
    usize n = (usize)SIDE * SIDE;
    u32 *m = alloc(n * sizeof *m);
    for (usize i = 0; i < n; i++) m[i] = (u32)(i * 2654435761u);
    return m;
}

static void row_case(void) {
    u32 *m = matrix();
    Mark t0 = mark_now();
    u64 sum = 0;
    for (int round = 0; round < ROW_ROUNDS; round++) {
        for (usize r = 0; r < SIDE; r++) {
            u64 s = 0;
            for (usize c = 0; c < SIDE; c++) s += m[r * SIDE + c];
            sum = sum * 31 + s;
        }
    }
    report("sum-rows", t0, sum);
    free(m);
}

static void col_case(void) {
    u32 *m = matrix();
    Mark t0 = mark_now();
    u64 sum = 0;
    for (int round = 0; round < COL_ROUNDS; round++) {
        for (usize c = 0; c < SIDE; c++) {
            u64 s = 0;
            for (usize r = 0; r < SIDE; r++) s += m[r * SIDE + c];
            sum = sum * 31 + s;
        }
    }
    report("sum-cols", t0, sum);
    free(m);
}

int main(int argc, char **argv) {
    u64 sel = selected(argc, argv);
    if (want(sel, 1)) copy_case();
    if (want(sel, 2)) fill_case();
    if (want(sel, 3)) move_case();
    if (want(sel, 4)) alloc_case();
    if (want(sel, 5)) chase_case();
    if (want(sel, 6)) row_case();
    if (want(sel, 7)) col_case();
    return 0;
}
