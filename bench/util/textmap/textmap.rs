// util twin of textmap.xl: Rust's std HashMap<String, u64> (hashbrown with SipHash-1-3).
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
    fn below(&mut self, n: u64) -> u64 { self.next() % n }
}

const NS: usize = 500000;
const ROUNDS: usize = 3;
const DISTINCT: usize = 50000;
const STREAM: usize = 2000000;

fn names(n: usize, step: usize, prefix: &str) -> Vec<String> {
    (0..n).map(|i| format!("{}{}", prefix, i * step % n)).collect()
}

fn filled(ns: &[String]) -> HashMap<String, u64> {
    let mut m = HashMap::new();
    for i in 0..ns.len() {
        m.insert(ns[i].clone(), i as u64);
    }
    m
}

fn main() {
    let sel: u64 = std::env::args().nth(1).and_then(|s| s.parse().ok()).unwrap_or(0);
    let want = |k: u64| sel == 0 || sel == k;
    if want(1) {
        let ns = names(NS, 1, "key");
        let t0 = Instant::now();
        let mut m = HashMap::new();
        for i in 0..NS {
            m.insert(ns[i].clone(), i as u64);
        }
        bench::report("insert", t0, m.len() as u64);
    }
    if want(2) {
        let ns = names(NS, 1, "key");
        let m = filled(&ns);
        let probes = names(NS, 7919, "key");
        let t0 = Instant::now();
        let mut sum: u64 = 0;
        for _ in 0..ROUNDS {
            for i in 0..NS {
                if let Some(v) = m.get(probes[i].as_str()) {
                    sum = sum.wrapping_add(v + 1);
                }
            }
        }
        bench::report("lookup-hit", t0, sum);
    }
    if want(3) {
        let ns = names(NS, 1, "key");
        let m = filled(&ns);
        let probes = names(NS, 7919, "kez");
        let t0 = Instant::now();
        let mut sum: u64 = 0;
        for _ in 0..ROUNDS {
            for i in 0..NS {
                if m.get(probes[i].as_str()).is_none() {
                    sum += 1;
                }
            }
        }
        bench::report("lookup-miss", t0, sum);
    }
    if want(4) {
        let ns = names(DISTINCT, 1, "ident_");
        let mut r = Rng::new(4);
        let stream: Vec<u32> = (0..STREAM).map(|_| r.below(DISTINCT as u64) as u32).collect();
        let t0 = Instant::now();
        let mut m: HashMap<String, u64> = HashMap::new();
        let mut sum: u64 = 0;
        for i in 0..STREAM {
            let s = ns[stream[i] as usize].as_str();
            let id = match m.get(s) {
                Some(v) => *v,
                None => {
                    let n = m.len() as u64;
                    m.insert(s.to_string(), n);
                    n
                }
            };
            sum = sum.wrapping_add(id);
        }
        bench::report("intern", t0, sum.wrapping_add(m.len() as u64));
    }
}
