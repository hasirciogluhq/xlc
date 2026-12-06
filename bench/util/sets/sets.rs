// util twin of sets.xl: Rust's std HashSet<u32> (hashbrown with SipHash-1-3), the set its standard
// library offers.
use std::collections::HashSet;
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

const U: u64 = 1000000;
const INSERTS: usize = 1000000;
const ROUNDS: usize = 3;
const PASSES: usize = 20;
const SETS: usize = 2000;
const PER_SET: usize = 64;
const FLOW_U: u64 = 8192;
const FLOW_ROUNDS: usize = 20;
const SCRATCH: usize = 200000;
const SCRATCH_FILL: usize = 50;
const SCRATCH_U: u64 = 4096;

fn main() {
    let sel: u64 = std::env::args().nth(1).and_then(|s| s.parse().ok()).unwrap_or(0);
    let want = |k: u64| sel == 0 || sel == k;
    if want(1) {
        let mut r = Rng::new(1);
        let t0 = Instant::now();
        let mut s: HashSet<u32> = HashSet::new();
        for _ in 0..INSERTS {
            s.insert(r.below(U) as u32);
        }
        let mut hits: u64 = 0;
        for _ in 0..ROUNDS {
            for _ in 0..INSERTS {
                if s.contains(&(r.below(U) as u32)) {
                    hits += 1;
                }
            }
        }
        bench::report("insert-contains", t0, hits + s.len() as u64);
    }
    if want(2) {
        let mut r = Rng::new(2);
        let mut s: HashSet<u32> = HashSet::new();
        for _ in 0..INSERTS / 4 {
            s.insert(r.below(U) as u32);
        }
        let t0 = Instant::now();
        let mut sum: u64 = 0;
        for pass in 0..PASSES {
            for &i in &s {
                sum = sum.wrapping_add(i as u64 + pass as u64);
            }
        }
        bench::report("iterate", t0, sum);
    }
    if want(3) {
        let mut r = Rng::new(3);
        let mut sets: Vec<HashSet<u32>> = Vec::new();
        for _ in 0..SETS {
            let mut s = HashSet::new();
            for _ in 0..PER_SET {
                s.insert(r.below(FLOW_U) as u32);
            }
            sets.push(s);
        }
        let t0 = Instant::now();
        let mut total: u64 = 0;
        for round in 0..FLOW_ROUNDS {
            let mut acc: HashSet<u32> = HashSet::new();
            for k in 0..SETS {
                if (k + round) % 2 == 0 {
                    acc.extend(sets[k].iter().copied());
                }
            }
            total += acc.len() as u64;
        }
        bench::report("union", t0, total);
    }
    if want(4) {
        let mut r = Rng::new(4);
        let mut s: HashSet<u32> = HashSet::new();
        let t0 = Instant::now();
        let mut sum: u64 = 0;
        for _ in 0..SCRATCH {
            for _ in 0..SCRATCH_FILL {
                s.insert((r.next() & (SCRATCH_U - 1)) as u32);
            }
            sum += s.len() as u64;
            s.clear();
        }
        bench::report("scratch", t0, sum);
    }
}
