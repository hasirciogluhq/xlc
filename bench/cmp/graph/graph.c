// cmp twin of graph.xl.
#include "../../lib/bench/bench.h"

#define SIDE ((usize)1500)
#define NODES ((usize)200000)
#define EDGES ((usize)1000000)

static void bfs_grid(void) {
    usize n = SIDE * SIDE;
    Rng r = rng(41);
    u8 *walls = alloc(n);
    for (usize i = 0; i < n; i++) walls[i] = rng_next(&r) % 100 < 20;
    walls[0] = 0;
    walls[1] = 0;
    walls[SIDE] = 0;
    i32 *dist = alloc(n * sizeof *dist);
    u32 *queue = alloc(n * sizeof *queue);
    for (usize i = 0; i < n; i++) dist[i] = -1;
    memset(queue, 0, n * sizeof *queue);
    Mark t0 = mark_now();
    usize head = 0;
    usize tail = 1;
    queue[0] = 0;
    dist[0] = 0;
    while (head < tail) {
        usize c = queue[head++];
        usize x = c % SIDE;
        i32 d = dist[c] + 1;
        if (x > 0 && walls[c - 1] == 0 && dist[c - 1] < 0) {
            dist[c - 1] = d;
            queue[tail++] = (u32)(c - 1);
        }
        if (x + 1 < SIDE && walls[c + 1] == 0 && dist[c + 1] < 0) {
            dist[c + 1] = d;
            queue[tail++] = (u32)(c + 1);
        }
        if (c >= SIDE && walls[c - SIDE] == 0 && dist[c - SIDE] < 0) {
            dist[c - SIDE] = d;
            queue[tail++] = (u32)(c - SIDE);
        }
        if (c + SIDE < n && walls[c + SIDE] == 0 && dist[c + SIDE] < 0) {
            dist[c + SIDE] = d;
            queue[tail++] = (u32)(c + SIDE);
        }
    }
    u64 sum = 0;
    for (usize i = 0; i < n; i++) {
        if (dist[i] > 0) sum += (u64)dist[i];
    }
    report("bfs-grid", t0, sum * 31 + tail);
    free(queue);
    free(dist);
    free(walls);
}

/// A binary min-heap in an array that grows by doubling.
typedef struct {
    u64 *a;
    usize len;
    usize cap;
} Heap;

static void swap_u64(u64 *a, u64 *b) {
    u64 t = *a;
    *a = *b;
    *b = t;
}

static void heap_push(Heap *h, u64 x) {
    if (h->len == h->cap) {
        h->cap = h->cap ? h->cap * 2 : 4;
        h->a = realloc(h->a, h->cap * sizeof *h->a);
        if (!h->a) abort();
    }
    u64 *a = h->a;
    usize i = h->len++;
    a[i] = x;
    while (i > 0) {
        usize p = (i - 1) / 2;
        if (a[p] <= a[i]) break;
        swap_u64(&a[p], &a[i]);
        i = p;
    }
}

static u64 heap_pop(Heap *h) {
    u64 *a = h->a;
    u64 top = a[0];
    usize n = --h->len;
    if (n == 0) return top;
    a[0] = a[n];
    usize i = 0;
    for (;;) {
        usize l = i * 2 + 1;
        if (l >= n) break;
        usize m = l;
        if (l + 1 < n && a[l + 1] < a[l]) m = l + 1;
        if (a[i] <= a[m]) break;
        swap_u64(&a[i], &a[m]);
        i = m;
    }
    return top;
}

static void dijkstra(void) {
    Rng r = rng(43);
    u32 *from = alloc(EDGES * sizeof *from);
    u32 *to = alloc(EDGES * sizeof *to);
    u32 *weight = alloc(EDGES * sizeof *weight);
    u32 *start = alloc((NODES + 1) * sizeof *start);
    memset(start, 0, (NODES + 1) * sizeof *start);
    for (usize e = 0; e < EDGES; e++) {
        from[e] = (u32)(rng_next(&r) % NODES);
        to[e] = (u32)(rng_next(&r) % NODES);
        weight[e] = (u32)(rng_next(&r) % 100 + 1);
        start[from[e] + 1]++;
    }
    for (usize i = 0; i < NODES; i++) start[i + 1] += start[i];
    u32 *fill = alloc((NODES + 1) * sizeof *fill);
    memcpy(fill, start, (NODES + 1) * sizeof *fill);
    u64 *adj = alloc(EDGES * sizeof *adj);
    for (usize e = 0; e < EDGES; e++) adj[fill[from[e]]++] = (u64)weight[e] << 32 | to[e];
    const u64 inf = 0xffffffffffff;
    u64 *dist = alloc(NODES * sizeof *dist);
    for (usize i = 0; i < NODES; i++) dist[i] = inf;
    Mark t0 = mark_now();
    Heap heap = {0};
    dist[0] = 0;
    heap_push(&heap, 0);
    while (heap.len > 0) {
        u64 top = heap_pop(&heap);
        u64 d = top >> 20;
        usize u = top & 0xfffff;
        if (d > dist[u]) continue;
        for (usize k = start[u]; k < start[u + 1]; k++) {
            usize v = adj[k] & 0xffffffff;
            u64 nd = d + (adj[k] >> 32);
            if (nd < dist[v]) {
                dist[v] = nd;
                heap_push(&heap, nd << 20 | v);
            }
        }
    }
    u64 sum = 0;
    u64 reached = 0;
    for (usize i = 0; i < NODES; i++) {
        if (dist[i] != inf) {
            sum += dist[i];
            reached++;
        }
    }
    report("dijkstra", t0, sum * 31 + reached);
    free(heap.a);
    free(dist);
    free(adj);
    free(fill);
    free(start);
    free(weight);
    free(to);
    free(from);
}

static usize find(u32 *p, usize i) {
    while (p[i] != i) {
        p[i] = p[p[i]];
        i = p[i];
    }
    return i;
}

static void union_find(void) {
    usize n = 1000000;
    u32 *p = alloc(n * sizeof *p);
    u32 *size = alloc(n * sizeof *size);
    for (usize i = 0; i < n; i++) {
        p[i] = (u32)i;
        size[i] = 1;
    }
    Rng r = rng(47);
    Mark t0 = mark_now();
    u64 sets = n;
    for (usize i = 0; i < n * 2; i++) {
        usize a = find(p, rng_next(&r) % n);
        usize b = find(p, rng_next(&r) % n);
        if (a != b) {
            if (size[a] < size[b]) {
                usize t = a;
                a = b;
                b = t;
            }
            p[b] = (u32)a;
            size[a] += size[b];
            sets--;
        }
    }
    u64 sum = 0;
    for (usize i = 0; i < n; i++) sum += find(p, i);
    report("union-find", t0, sum * 31 + sets);
    free(size);
    free(p);
}

int main(int argc, char **argv) {
    u64 sel = selected(argc, argv);
    if (want(sel, 1)) bfs_grid();
    if (want(sel, 2)) dijkstra();
    if (want(sel, 3)) union_find();
    return 0;
}
