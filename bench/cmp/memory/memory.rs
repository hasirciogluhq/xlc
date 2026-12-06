// cmp twin of memory.xl.
#[path = "../../lib/bench/bench.rs"] mod bench; use bench::Instant;

struct Rng(u64);
impl Rng {
    fn new(seed: u64) -> Rng { Rng(if seed == 0 { 0x9e3779b97f4a7c15 } else { seed }) }
    fn next(&mut self) -> u64 {
        let mut x = self.0;
        x ^= x >> 12;
        x ^= x << 25;
        x ^= x >> 27;
        self.0 = x;
        x.wrapping_mul(0x2545f4914f6cdd1d)
    }
    fn below(&mut self, n: u64) -> u64 { self.next() % n }
}

fn report(name: &str, start: Instant, sum: u64) {
    bench::report(name, start, sum);
}

const WORDS: usize = 8388608;
const BYTES: usize = 67108864;
const COPY_ROUNDS: usize = 20;
const FILL_ROUNDS: usize = 20;
const MOVE_ROUNDS: usize = 20;
const NODES: usize = 1000000;
const NODE_ROUNDS: usize = 4;
const CHASE_N: usize = 16777216;
const CHASE_STEPS: usize = 4000000;
const SIDE: usize = 4096;
const ROW_ROUNDS: usize = 16;
const COL_ROUNDS: usize = 1;

struct Node { a: u64, b: u64, c: u64, d: u64 }

fn pattern(i: usize) -> u64 {
    (i as u64).wrapping_mul(0x9e3779b97f4a7c15)
}

fn bytes(n: usize) -> Vec<u8> {
    let mut p = vec![0u8; n];
    for i in 0..n {
        p[i] = (pattern(i) >> 56) as u8;
    }
    p
}

fn sample_bytes(p: &[u8]) -> u64 {
    let mut sum: u64 = 0;
    let mut i = 0;
    while i < p.len() {
        sum = sum.wrapping_mul(31).wrapping_add(p[i] as u64);
        i += 4099;
    }
    sum
}

/// The same sample over the little-endian bytes of `p`.
fn sample_words(p: &[u64]) -> u64 {
    let mut sum: u64 = 0;
    let mut i = 0;
    while i < p.len() * 8 {
        let b = (p[i / 8] >> (8 * (i % 8))) as u8;
        sum = sum.wrapping_mul(31).wrapping_add(b as u64);
        i += 4099;
    }
    sum
}

fn copy_case() {
    let mut src = vec![0u64; WORDS];
    let mut dst = vec![0u64; WORDS];
    for i in 0..WORDS {
        src[i] = pattern(i);
        dst[i] = i as u64;
    }
    let t0 = Instant::now();
    let mut sum: u64 = 0;
    for r in 0..COPY_ROUNDS {
        src[r] = src[r].wrapping_add(r as u64);
        dst.copy_from_slice(&src);
        sum = sum.wrapping_add(dst[(r * 1000003) % WORDS]);
    }
    sum = sum.wrapping_add(sample_words(&dst));
    report("memcpy", t0, sum);
}

fn fill_case() {
    let mut buf = bytes(BYTES);
    let t0 = Instant::now();
    let mut sum: u64 = 0;
    for r in 0..FILL_ROUNDS {
        let v = (r * 37 + 1) as u8;
        buf.fill(v);
        sum = sum.wrapping_add(sample_bytes(&buf));
    }
    report("memset", t0, sum);
}

fn move_case() {
    let mut buf = bytes(BYTES);
    let t0 = Instant::now();
    let mut sum: u64 = 0;
    for r in 0..MOVE_ROUNDS {
        let off = 1 + r % 7;
        if r % 2 == 0 {
            buf.copy_within(off..BYTES, 0);
        } else {
            buf.copy_within(0..BYTES - off, off);
        }
        sum = sum.wrapping_add(buf[(r * 1000003) % BYTES] as u64);
    }
    sum = sum.wrapping_add(sample_bytes(&buf));
    report("memmove", t0, sum);
}

fn alloc_case() {
    let mut ptrs: Vec<Box<Node>> = Vec::with_capacity(NODES);
    let t0 = Instant::now();
    let mut sum: u64 = 0;
    for round in 0..NODE_ROUNDS {
        let r = round as u64;
        for i in 0..NODES {
            let x = i as u64;
            ptrs.push(Box::new(Node { a: x, b: x.wrapping_mul(3), c: r, d: x ^ r }));
        }
        for p in ptrs.iter() {
            sum = sum.wrapping_add(p.a.wrapping_add(p.b.wrapping_mul(p.c)).wrapping_add(p.d));
        }
        ptrs.clear();
    }
    report("alloc-small", t0, sum);
}

fn chase_case() {
    let mut next = vec![0u32; CHASE_N];
    for i in 0..CHASE_N {
        next[i] = i as u32;
    }
    let mut r = Rng::new(5);
    let mut i = CHASE_N - 1;
    while i > 0 {
        let j = r.below(i as u64) as usize;
        next.swap(i, j);
        i -= 1;
    }
    let t0 = Instant::now();
    let mut k: usize = 0;
    let mut sum: u64 = 0;
    for _ in 0..CHASE_STEPS {
        k = next[k] as usize;
        sum = sum.wrapping_add(k as u64);
    }
    report("pointer-chase", t0, sum);
}

fn matrix() -> Vec<u32> {
    let n = SIDE * SIDE;
    let mut m = vec![0u32; n];
    for i in 0..n {
        m[i] = (i as u64).wrapping_mul(2654435761) as u32;
    }
    m
}

fn row_case() {
    let m = matrix();
    let t0 = Instant::now();
    let mut sum: u64 = 0;
    for _ in 0..ROW_ROUNDS {
        for r in 0..SIDE {
            let mut s: u64 = 0;
            for c in 0..SIDE {
                s = s.wrapping_add(m[r * SIDE + c] as u64);
            }
            sum = sum.wrapping_mul(31).wrapping_add(s);
        }
    }
    report("sum-rows", t0, sum);
}

fn col_case() {
    let m = matrix();
    let t0 = Instant::now();
    let mut sum: u64 = 0;
    for _ in 0..COL_ROUNDS {
        for c in 0..SIDE {
            let mut s: u64 = 0;
            for r in 0..SIDE {
                s = s.wrapping_add(m[r * SIDE + c] as u64);
            }
            sum = sum.wrapping_mul(31).wrapping_add(s);
        }
    }
    report("sum-cols", t0, sum);
}

fn main() {
    let sel: u64 = std::env::args().nth(1).and_then(|s| s.parse().ok()).unwrap_or(0);
    let want = |k: u64| sel == 0 || sel == k;
    if want(1) { copy_case(); }
    if want(2) { fill_case(); }
    if want(3) { move_case(); }
    if want(4) { alloc_case(); }
    if want(5) { chase_case(); }
    if want(6) { row_case(); }
    if want(7) { col_case(); }
}
