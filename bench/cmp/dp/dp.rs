// bench twin of dp.xl.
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

fn dna(n: usize, seed: u64) -> Vec<u8> {
    let mut r = Rng::new(seed);
    (0..n).map(|_| r.below(4) as u8).collect()
}

fn lcs() {
    let n = 5000;
    let a = dna(n, 51);
    let b = dna(n, 52);
    let mut row = vec![0u32; n + 1];
    let t0 = Instant::now();
    for i in 1..n + 1 {
        let mut diag = 0;
        for j in 1..n + 1 {
            let up = row[j];
            if a[i - 1] == b[j - 1] {
                row[j] = diag + 1;
            } else if row[j - 1] > up {
                row[j] = row[j - 1];
            }
            diag = up;
        }
    }
    report("lcs", t0, row[n] as u64);
}

fn levenshtein() {
    let n = 4000;
    let a = dna(n, 53);
    let b = dna(n, 54);
    let mut row: Vec<u32> = (0..n as u32 + 1).collect();
    let t0 = Instant::now();
    for i in 1..n + 1 {
        let mut diag = row[0];
        row[0] = i as u32;
        for j in 1..n + 1 {
            let up = row[j];
            let mut best = diag + if a[i - 1] == b[j - 1] { 0 } else { 1 };
            if up + 1 < best { best = up + 1; }
            if row[j - 1] + 1 < best { best = row[j - 1] + 1; }
            row[j] = best;
            diag = up;
        }
    }
    report("levenshtein", t0, row[n] as u64);
}

fn knapsack() {
    let items = 1000;
    let cap = 20000;
    let mut r = Rng::new(55);
    let mut w = vec![0u32; items];
    let mut val = vec![0u32; items];
    for i in 0..items {
        w[i] = (r.below(200) + 1) as u32;
        val[i] = (r.below(1000) + 1) as u32;
    }
    let mut dp = vec![0u64; cap + 1];
    let t0 = Instant::now();
    for i in 0..items {
        let wi = w[i] as usize;
        let vi = val[i] as u64;
        let mut c = cap;
        while c >= wi {
            let take = dp[c - wi] + vi;
            if take > dp[c] { dp[c] = take; }
            c -= 1;
        }
    }
    report("knapsack", t0, dp[cap]);
}

fn main() {
    let sel: u64 = std::env::args().nth(1).and_then(|s| s.parse().ok()).unwrap_or(0);
    if sel == 0 || sel == 1 { lcs(); }
    if sel == 0 || sel == 2 { levenshtein(); }
    if sel == 0 || sel == 3 { knapsack(); }
}
