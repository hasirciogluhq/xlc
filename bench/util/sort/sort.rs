// util twin of sort.xl: Rust's sort_unstable (ipnsort) for plain keys and the stable sort_by_key /
// sort_by (driftsort) for the argsorts.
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
}

const N: usize = 1000000;
const NT: usize = 200000;

fn words(n: usize, seed: u64, m: u64) -> Vec<u64> {
    let mut r = Rng::new(seed);
    (0..n).map(|_| { let x = r.next(); if m == 0 { x } else { x % m } }).collect()
}

fn weigh(v: &[u64]) -> u64 {
    let mut s: u64 = 0;
    for i in 0..v.len() {
        s = s.wrapping_add(v[i].wrapping_mul(i as u64 + 1));
    }
    s
}

fn weigh_order(v: &[u32]) -> u64 {
    let mut s: u64 = 0;
    for i in 0..v.len() {
        s = s.wrapping_add((v[i] as u64).wrapping_mul(i as u64 + 1));
    }
    s
}

fn main() {
    let sel: u64 = std::env::args().nth(1).and_then(|s| s.parse().ok()).unwrap_or(0);
    let want = |k: u64| sel == 0 || sel == k;
    if want(1) {
        let mut v = words(N, 1, 0);
        let t0 = Instant::now();
        v.sort_unstable();
        bench::report("u64-random", t0, weigh(&v));
    }
    if want(2) {
        let mut v = words(N, 2, 65536);
        let t0 = Instant::now();
        v.sort_unstable();
        bench::report("u64-small", t0, weigh(&v));
    }
    if want(3) {
        let w = words(N, 3, 0);
        let mut v: Vec<u32> = w.iter().map(|x| (x >> 32) as u32).collect();
        let t0 = Instant::now();
        v.sort_unstable();
        let mut s: u64 = 0;
        for i in 0..N {
            s = s.wrapping_add((v[i] as u64).wrapping_mul(i as u64 + 1));
        }
        bench::report("u32-random", t0, s);
    }
    if want(4) {
        let k = words(N, 4, 1000);
        let t0 = Instant::now();
        let mut order: Vec<u32> = (0..N as u32).collect();
        order.sort_by_key(|&i| k[i as usize]);
        bench::report("argsort-ties", t0, weigh_order(&order));
    }
    if want(5) {
        let mut r = Rng::new(5);
        let owned: Vec<String> = (0..NT).map(|_| { let x = r.next(); format!("sym_{}_{}", x % 97, (x >> 8) % 50000) }).collect();
        let t0 = Instant::now();
        let mut order: Vec<u32> = (0..NT as u32).collect();
        order.sort_by(|&a, &b| owned[a as usize].as_bytes().cmp(owned[b as usize].as_bytes()));
        bench::report("argsort-names", t0, weigh_order(&order));
    }
}
