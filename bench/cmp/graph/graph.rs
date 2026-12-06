// bench twin of graph.xl.
#[path = "../../lib/bench/bench.rs"] mod bench; use bench::Instant;

struct Rng(u64);

impl Rng {
    fn new(seed: u64) -> Rng {
        Rng(if seed == 0 { 0x9e3779b97f4a7c15 } else { seed })
    }
    fn next(&mut self) -> u64 {
        let mut x = self.0;
        x ^= x >> 12;
        x ^= x << 25;
        x ^= x >> 27;
        self.0 = x;
        x.wrapping_mul(0x2545f4914f6cdd1d)
    }
    fn below(&mut self, n: u64) -> u64 {
        self.next() % n
    }
}

fn report(name: &str, start: Instant, sum: u64) {
    bench::report(name, start, sum);
}

const SIDE: usize = 1500;
const NODES: usize = 200000;
const EDGES: usize = 1000000;

fn bfs_grid() {
    let n = SIDE * SIDE;
    let mut r = Rng::new(41);
    let mut walls = vec![0u8; n];
    for w in walls.iter_mut() {
        *w = if r.below(100) < 20 { 1 } else { 0 };
    }
    walls[0] = 0;
    walls[1] = 0;
    walls[SIDE] = 0;
    let mut dist = vec![-1i32; n];
    let mut queue = vec![0u32; n];
    let t0 = Instant::now();
    let mut head = 0;
    let mut tail = 1;
    queue[0] = 0;
    dist[0] = 0;
    while head < tail {
        let c = queue[head] as usize;
        head += 1;
        let x = c % SIDE;
        let d = dist[c] + 1;
        if x > 0 && walls[c - 1] == 0 && dist[c - 1] < 0 {
            dist[c - 1] = d;
            queue[tail] = (c - 1) as u32;
            tail += 1;
        }
        if x + 1 < SIDE && walls[c + 1] == 0 && dist[c + 1] < 0 {
            dist[c + 1] = d;
            queue[tail] = (c + 1) as u32;
            tail += 1;
        }
        if c >= SIDE && walls[c - SIDE] == 0 && dist[c - SIDE] < 0 {
            dist[c - SIDE] = d;
            queue[tail] = (c - SIDE) as u32;
            tail += 1;
        }
        if c + SIDE < n && walls[c + SIDE] == 0 && dist[c + SIDE] < 0 {
            dist[c + SIDE] = d;
            queue[tail] = (c + SIDE) as u32;
            tail += 1;
        }
    }
    let mut sum: u64 = 0;
    for &d in &dist {
        if d > 0 {
            sum += d as u64;
        }
    }
    report("bfs-grid", t0, sum.wrapping_mul(31).wrapping_add(tail as u64));
}

fn heap_push(a: &mut Vec<u64>, x: u64) {
    a.push(x);
    let mut i = a.len() - 1;
    while i > 0 {
        let p = (i - 1) / 2;
        if a[p] <= a[i] { break; }
        a.swap(p, i);
        i = p;
    }
}

fn heap_pop(a: &mut Vec<u64>) -> u64 {
    let top = a[0];
    let last = a.pop().unwrap();
    let n = a.len();
    if n == 0 { return top; }
    a[0] = last;
    let mut i = 0;
    loop {
        let l = i * 2 + 1;
        if l >= n { break; }
        let mut m = l;
        if l + 1 < n && a[l + 1] < a[l] { m = l + 1; }
        if a[i] <= a[m] { break; }
        a.swap(i, m);
        i = m;
    }
    top
}

fn dijkstra() {
    let mut r = Rng::new(43);
    let mut from = vec![0u32; EDGES];
    let mut to = vec![0u32; EDGES];
    let mut weight = vec![0u32; EDGES];
    let mut start = vec![0u32; NODES + 1];
    for e in 0..EDGES {
        let u = r.below(NODES as u64) as u32;
        from[e] = u;
        to[e] = r.below(NODES as u64) as u32;
        weight[e] = (r.below(100) + 1) as u32;
        start[u as usize + 1] += 1;
    }
    for i in 0..NODES {
        start[i + 1] += start[i];
    }
    let mut fill = start.clone();
    let mut adj = vec![0u64; EDGES];
    for e in 0..EDGES {
        let u = from[e] as usize;
        adj[fill[u] as usize] = (weight[e] as u64) << 32 | to[e] as u64;
        fill[u] += 1;
    }
    let inf: u64 = 0xffffffffffff;
    let mut dist = vec![inf; NODES];
    let t0 = Instant::now();
    let mut heap: Vec<u64> = Vec::new();
    dist[0] = 0;
    heap_push(&mut heap, 0);
    while !heap.is_empty() {
        let top = heap_pop(&mut heap);
        let d = top >> 20;
        let u = (top & 0xfffff) as usize;
        if d > dist[u] { continue; }
        for k in start[u] as usize..start[u + 1] as usize {
            let v = (adj[k] & 0xffffffff) as usize;
            let nd = d + (adj[k] >> 32);
            if nd < dist[v] {
                dist[v] = nd;
                heap_push(&mut heap, nd << 20 | v as u64);
            }
        }
    }
    let mut sum: u64 = 0;
    let mut reached: u64 = 0;
    for &d in &dist {
        if d != inf {
            sum += d;
            reached += 1;
        }
    }
    report("dijkstra", t0, sum.wrapping_mul(31).wrapping_add(reached));
}

fn find(p: &mut [u32], x: usize) -> usize {
    let mut i = x;
    while p[i] as usize != i {
        p[i] = p[p[i] as usize];
        i = p[i] as usize;
    }
    i
}

fn union_find() {
    let n: usize = 1000000;
    let mut p: Vec<u32> = (0..n as u32).collect();
    let mut size = vec![1u32; n];
    let mut r = Rng::new(47);
    let t0 = Instant::now();
    let mut sets = n as u64;
    for _ in 0..n * 2 {
        let mut a = find(&mut p, r.below(n as u64) as usize);
        let mut b = find(&mut p, r.below(n as u64) as usize);
        if a != b {
            if size[a] < size[b] {
                std::mem::swap(&mut a, &mut b);
            }
            p[b] = a as u32;
            size[a] += size[b];
            sets -= 1;
        }
    }
    let mut sum: u64 = 0;
    for i in 0..n {
        sum += find(&mut p, i) as u64;
    }
    report("union-find", t0, sum.wrapping_mul(31).wrapping_add(sets));
}

fn main() {
    let sel: u64 = std::env::args().nth(1).and_then(|s| s.parse().ok()).unwrap_or(0);
    if sel == 0 || sel == 1 { bfs_grid(); }
    if sel == 0 || sel == 2 { dijkstra(); }
    if sel == 0 || sel == 3 { union_find(); }
}
