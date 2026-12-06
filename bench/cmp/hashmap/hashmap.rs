// cmp twin of hashmap.xl.
use std::collections::HashMap;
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

fn report(name: &str, start: Instant, sum: u64) {
    bench::report(name, start, sum);
}

const N: usize = 1000000;
const LOOKUP_ROUNDS: usize = 3;
const ITER_PASSES: usize = 20;
const NS: usize = 500000;

fn keys(n: usize, seed: u64) -> Vec<u64> {
    let mut r = Rng::new(seed);
    (0..n).map(|_| r.next()).collect()
}

fn filled(k: &[u64]) -> HashMap<u64, u64> {
    let mut m = HashMap::new();
    for i in 0..k.len() {
        m.insert(k[i], i as u64);
    }
    m
}

fn names(n: usize, step: usize) -> Vec<String> {
    (0..n).map(|i| format!("key{}", i * step % n)).collect()
}

fn main() {
    let sel: u64 = std::env::args().nth(1).and_then(|s| s.parse().ok()).unwrap_or(0);
    let want = |k: u64| sel == 0 || sel == k;
    if want(1) {
        let k = keys(N, 1);
        let t0 = Instant::now();
        let mut m = HashMap::new();
        for i in 0..N {
            m.insert(k[i], i as u64);
        }
        report("insert", t0, m.len() as u64);
    }
    if want(2) {
        let k = keys(N, 2);
        let m = filled(&k);
        let t0 = Instant::now();
        let mut sum: u64 = 0;
        for round in 0..LOOKUP_ROUNDS {
            for i in 0..N {
                if let Some(v) = m.get(&k[i]) {
                    sum = sum.wrapping_add(v.wrapping_add(round as u64));
                }
            }
        }
        report("lookup-hit", t0, sum);
    }
    if want(3) {
        let k = keys(N, 3);
        let m = filled(&k);
        let miss = keys(N, 33);
        let t0 = Instant::now();
        let mut sum: u64 = 0;
        for round in 0..LOOKUP_ROUNDS {
            for i in 0..N {
                match m.get(&miss[i].wrapping_add(round as u64)) {
                    Some(v) => sum = sum.wrapping_add(*v),
                    None => sum = sum.wrapping_add(1),
                }
            }
        }
        report("lookup-miss", t0, sum);
    }
    if want(4) {
        let k = keys(N, 4);
        let mut m = filled(&k);
        let t0 = Instant::now();
        let mut sum: u64 = 0;
        for i in 0..N / 2 {
            if let Some(v) = m.remove(&k[i * 2]) {
                sum = sum.wrapping_add(v);
            }
        }
        report("remove", t0, sum.wrapping_add(m.len() as u64));
    }
    if want(5) {
        let k = keys(N, 5);
        let m = filled(&k);
        let t0 = Instant::now();
        let mut sum: u64 = 0;
        for pass in 0..ITER_PASSES {
            for (key, v) in &m {
                sum = sum.wrapping_add((key ^ v).wrapping_add(pass as u64));
            }
        }
        report("iterate", t0, sum);
    }
    if want(6) {
        let mut ins = names(NS, 1);
        let mut probes = names(NS, 7919);
        let t0 = Instant::now();
        let mut m = HashMap::new();
        let mut j: u64 = 0;
        while let Some(s) = ins.pop() {
            m.insert(s, j);
            j += 1;
        }
        let mut sum: u64 = 0;
        while let Some(p) = probes.pop() {
            if let Some(v) = m.get(&p) {
                sum = sum.wrapping_add(v + 1);
            }
        }
        report("string-keys", t0, sum.wrapping_add(m.len() as u64));
    }
}
