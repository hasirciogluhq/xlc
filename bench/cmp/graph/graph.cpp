// cmp twin of graph.xl.
#include "../../lib/bench/bench.h"

#include <numeric>
#include <utility>
#include <vector>

constexpr usize SIDE = 1500;
constexpr usize NODES = 200000;
constexpr usize EDGES = 1000000;

static void bfs_grid() {
    const usize n = SIDE * SIDE;
    Rng r = rng(41);
    std::vector<u8> walls(n);
    for (u8 &w : walls) w = rng_next(&r) % 100 < 20;
    walls[0] = 0;
    walls[1] = 0;
    walls[SIDE] = 0;
    std::vector<i32> dist(n, -1);
    std::vector<u32> queue(n);
    const Mark t0 = mark_now();
    usize head = 0;
    usize tail = 1;
    queue[0] = 0;
    dist[0] = 0;
    while (head < tail) {
        const usize c = queue[head++];
        const usize x = c % SIDE;
        const i32 d = dist[c] + 1;
        const auto visit = [&](usize to) {
            if (walls[to] == 0 && dist[to] < 0) {
                dist[to] = d;
                queue[tail++] = static_cast<u32>(to);
            }
        };
        if (x > 0) visit(c - 1);
        if (x + 1 < SIDE) visit(c + 1);
        if (c >= SIDE) visit(c - SIDE);
        if (c + SIDE < n) visit(c + SIDE);
    }
    u64 sum = 0;
    for (const i32 d : dist) {
        if (d > 0) sum += static_cast<u64>(d);
    }
    report("bfs-grid", t0, sum * 31 + tail);
}

/// A binary min-heap, written out as in the other twins.
class Heap {
public:
    bool empty() const { return a.empty(); }

    void push(u64 x) {
        a.push_back(x);
        usize i = a.size() - 1;
        while (i > 0) {
            const usize p = (i - 1) / 2;
            if (a[p] <= a[i]) break;
            std::swap(a[p], a[i]);
            i = p;
        }
    }

    u64 pop() {
        const u64 top = a[0];
        const u64 last = a.back();
        a.pop_back();
        const usize n = a.size();
        if (n == 0) return top;
        a[0] = last;
        usize i = 0;
        for (;;) {
            const usize l = i * 2 + 1;
            if (l >= n) break;
            usize m = l;
            if (l + 1 < n && a[l + 1] < a[l]) m = l + 1;
            if (a[i] <= a[m]) break;
            std::swap(a[i], a[m]);
            i = m;
        }
        return top;
    }

private:
    std::vector<u64> a;
};

static void dijkstra() {
    struct Edge {
        u32 from;
        u32 to;
        u32 weight;
    };
    Rng r = rng(43);
    std::vector<Edge> edges(EDGES);
    std::vector<u32> start(NODES + 1);
    for (Edge &e : edges) {
        e.from = static_cast<u32>(rng_next(&r) % NODES);
        e.to = static_cast<u32>(rng_next(&r) % NODES);
        e.weight = static_cast<u32>(rng_next(&r) % 100 + 1);
        start[e.from + 1]++;
    }
    std::partial_sum(start.begin(), start.end(), start.begin());
    std::vector<u32> fill = start;
    std::vector<u64> adj(EDGES);
    for (const Edge &e : edges) adj[fill[e.from]++] = static_cast<u64>(e.weight) << 32 | e.to;
    constexpr u64 inf = 0xffffffffffff;
    std::vector<u64> dist(NODES, inf);
    const Mark t0 = mark_now();
    Heap heap;
    dist[0] = 0;
    heap.push(0);
    while (!heap.empty()) {
        const u64 top = heap.pop();
        const u64 d = top >> 20;
        const usize u = top & 0xfffff;
        if (d > dist[u]) continue;
        for (usize k = start[u]; k < start[u + 1]; k++) {
            const usize v = adj[k] & 0xffffffff;
            const u64 nd = d + (adj[k] >> 32);
            if (nd < dist[v]) {
                dist[v] = nd;
                heap.push(nd << 20 | v);
            }
        }
    }
    u64 sum = 0;
    u64 reached = 0;
    for (const u64 d : dist) {
        if (d != inf) {
            sum += d;
            reached++;
        }
    }
    report("dijkstra", t0, sum * 31 + reached);
}

static usize find(std::vector<u32> &p, usize i) {
    while (p[i] != i) {
        p[i] = p[p[i]];
        i = p[i];
    }
    return i;
}

static void union_find() {
    const usize n = 1000000;
    std::vector<u32> p(n);
    std::iota(p.begin(), p.end(), 0u);
    std::vector<u32> size(n, 1);
    Rng r = rng(47);
    const Mark t0 = mark_now();
    u64 sets = n;
    for (usize i = 0; i < n * 2; i++) {
        usize a = find(p, rng_next(&r) % n);
        usize b = find(p, rng_next(&r) % n);
        if (a != b) {
            if (size[a] < size[b]) std::swap(a, b);
            p[b] = static_cast<u32>(a);
            size[a] += size[b];
            sets--;
        }
    }
    u64 sum = 0;
    for (usize i = 0; i < n; i++) sum += find(p, i);
    report("union-find", t0, sum * 31 + sets);
}

int main(int argc, char **argv) {
    const u64 sel = selected(argc, argv);
    if (want(sel, 1)) bfs_grid();
    if (want(sel, 2)) dijkstra();
    if (want(sel, 3)) union_find();
}
