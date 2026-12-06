// bench twin of strings.xl.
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

const LEN: usize = 8388608;
const PLEN: usize = 10;

fn naive(t: &[u8], p: &[u8]) -> u64 {
    let (n, m) = (t.len(), p.len());
    let mut sum: u64 = 0;
    for i in 0..n - m + 1 {
        let mut j = 0;
        while j < m && t[i + j] == p[j] {
            j += 1;
        }
        if j == m {
            sum += i as u64 + 1;
        }
    }
    sum
}

fn kmp(t: &[u8], p: &[u8]) -> u64 {
    let m = p.len();
    let mut fail = vec![0usize; m];
    let mut k = 0;
    for i in 1..m {
        while k > 0 && p[i] != p[k] {
            k = fail[k - 1];
        }
        if p[i] == p[k] {
            k += 1;
        }
        fail[i] = k;
    }
    let mut sum: u64 = 0;
    let mut q = 0;
    for i in 0..t.len() {
        while q > 0 && t[i] != p[q] {
            q = fail[q - 1];
        }
        if t[i] == p[q] {
            q += 1;
        }
        if q == m {
            sum += (i + 1 - m) as u64 + 1;
            q = fail[q - 1];
        }
    }
    sum
}

fn rabin_karp(t: &[u8], p: &[u8]) -> u64 {
    let (n, m) = (t.len(), p.len());
    let base: u64 = 257;
    let mut top: u64 = 1;
    let mut hp: u64 = 0;
    let mut ht: u64 = 0;
    for i in 0..m {
        hp = hp.wrapping_mul(base).wrapping_add(p[i] as u64);
        ht = ht.wrapping_mul(base).wrapping_add(t[i] as u64);
        if i > 0 {
            top = top.wrapping_mul(base);
        }
    }
    let mut sum: u64 = 0;
    let mut i = 0;
    loop {
        if ht == hp {
            let mut j = 0;
            while j < m && t[i + j] == p[j] {
                j += 1;
            }
            if j == m {
                sum += i as u64 + 1;
            }
        }
        if i + m >= n { break; }
        ht = ht.wrapping_sub((t[i] as u64).wrapping_mul(top)).wrapping_mul(base).wrapping_add(t[i + m] as u64);
        i += 1;
    }
    sum
}

fn main() {
    let sel: u64 = std::env::args().nth(1).and_then(|s| s.parse().ok()).unwrap_or(0);
    let mut r = Rng::new(61);
    let text: Vec<u8> = (0..LEN).map(|_| b'a' + r.below(4) as u8).collect();
    let pat: Vec<u8> = text[LEN / 2..LEN / 2 + PLEN].to_vec();

    if sel == 0 || sel == 1 {
        let t0 = Instant::now();
        report("naive", t0, naive(&text, &pat));
    }
    if sel == 0 || sel == 2 {
        let t0 = Instant::now();
        report("kmp", t0, kmp(&text, &pat));
    }
    if sel == 0 || sel == 3 {
        let t0 = Instant::now();
        report("rabin-karp", t0, rabin_karp(&text, &pat));
    }
}
