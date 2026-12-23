# cmp twin of graph.xl.
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../lib/bench"))
from bench import mark_now, report, rng, selected, want

SIDE = 1500
NODES = 200000
EDGES = 1000000


def bfs_grid():
    side = SIDE
    n = side * side
    r = rng(41)
    walls = bytearray(r() % 100 < 20 for _ in range(n))
    walls[0] = 0
    walls[1] = 0
    walls[side] = 0
    dist = [-1] * n
    queue = [0] * n
    t0 = mark_now()
    head = 0
    tail = 1
    queue[0] = 0
    dist[0] = 0
    while head < tail:
        c = queue[head]
        head += 1
        x = c % side
        d = dist[c] + 1
        if x > 0 and walls[c - 1] == 0 and dist[c - 1] < 0:
            dist[c - 1] = d
            queue[tail] = c - 1
            tail += 1
        if x + 1 < side and walls[c + 1] == 0 and dist[c + 1] < 0:
            dist[c + 1] = d
            queue[tail] = c + 1
            tail += 1
        if c >= side and walls[c - side] == 0 and dist[c - side] < 0:
            dist[c - side] = d
            queue[tail] = c - side
            tail += 1
        if c + side < n and walls[c + side] == 0 and dist[c + side] < 0:
            dist[c + side] = d
            queue[tail] = c + side
            tail += 1
    total = 0
    for d in dist:
        if d > 0:
            total += d
    report("bfs-grid", t0, total * 31 + tail)


# A binary min-heap, written out as in the other twins.
def heap_push(a, x):
    a.append(x)
    i = len(a) - 1
    while i > 0:
        p = (i - 1) // 2
        if a[p] <= a[i]:
            break
        a[p], a[i] = a[i], a[p]
        i = p


def heap_pop(a):
    top = a[0]
    last = a.pop()
    n = len(a)
    if n == 0:
        return top
    a[0] = last
    i = 0
    while True:
        m = i * 2 + 1
        if m >= n:
            break
        if m + 1 < n and a[m + 1] < a[m]:
            m += 1
        if a[i] <= a[m]:
            break
        a[i], a[m] = a[m], a[i]
        i = m
    return top


def dijkstra():
    r = rng(43)
    edges = [(r() % NODES, r() % NODES, r() % 100 + 1) for _ in range(EDGES)]
    start = [0] * (NODES + 1)
    for u, _, _ in edges:
        start[u + 1] += 1
    for i in range(NODES):
        start[i + 1] += start[i]
    fill = start[:]
    adj = [0] * EDGES
    for u, v, weight in edges:
        adj[fill[u]] = weight << 32 | v
        fill[u] += 1
    inf = 0xFFFFFFFFFFFF
    dist = [inf] * NODES
    t0 = mark_now()
    heap = []
    dist[0] = 0
    heap_push(heap, 0)
    while heap:
        top = heap_pop(heap)
        d = top >> 20
        u = top & 0xFFFFF
        if d > dist[u]:
            continue
        for k in range(start[u], start[u + 1]):
            e = adj[k]
            v = e & 0xFFFFFFFF
            nd = d + (e >> 32)
            if nd < dist[v]:
                dist[v] = nd
                heap_push(heap, nd << 20 | v)
    total = 0
    reached = 0
    for d in dist:
        if d != inf:
            total += d
            reached += 1
    report("dijkstra", t0, total * 31 + reached)


def find(p, i):
    while p[i] != i:
        p[i] = p[p[i]]
        i = p[i]
    return i


def union_find():
    n = 1000000
    p = list(range(n))
    size = [1] * n
    r = rng(47)
    t0 = mark_now()
    sets = n
    for _ in range(n * 2):
        a = find(p, r() % n)
        b = find(p, r() % n)
        if a != b:
            if size[a] < size[b]:
                a, b = b, a
            p[b] = a
            size[a] += size[b]
            sets -= 1
    total = 0
    for i in range(n):
        total += find(p, i)
    report("union-find", t0, total * 31 + sets)


def main():
    sel = selected()
    if want(sel, 1):
        bfs_grid()
    if want(sel, 2):
        dijkstra()
    if want(sel, 3):
        union_find()


main()
