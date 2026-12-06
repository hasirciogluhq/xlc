// bench twin of search.xl.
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

const N: usize = 1048576;
const LOOKUPS: usize = 2000000;
const TABLE_BITS: u64 = 21;

fn lower_bound(a: &[u64], x: u64) -> usize {
    let mut lo = 0;
    let mut hi = a.len();
    while lo < hi {
        let mid = lo + (hi - lo) / 2;
        if a[mid] < x {
            lo = mid + 1;
        } else {
            hi = mid;
        }
    }
    lo
}

fn binary_search() {
    let v: Vec<u64> = (0..N).map(|i| i as u64 * 3).collect();
    let mut r = Rng::new(7);
    let t0 = Instant::now();
    let mut sum: u64 = 0;
    for _ in 0..LOOKUPS {
        sum = sum.wrapping_add(lower_bound(&v, r.below(N as u64 * 3)) as u64);
    }
    report("binary-search", t0, sum);
}

fn slot_of(key: u64) -> usize {
    (key.wrapping_mul(0x9e3779b97f4a7c15) >> (64 - TABLE_BITS)) as usize
}

fn open_addressing() {
    let cap: usize = 1 << TABLE_BITS;
    let mask = cap - 1;
    let mut k = vec![0u64; cap];
    let mut w = vec![0u64; cap];
    let t0 = Instant::now();
    let mut r = Rng::new(11);
    for i in 0..N {
        let key = r.next() | 1;
        let mut s = slot_of(key);
        while k[s] != 0 && k[s] != key {
            s = (s + 1) & mask;
        }
        k[s] = key;
        w[s] = i as u64;
    }
    let mut sum: u64 = 0;
    let mut found: u64 = 0;
    let mut r = Rng::new(11);
    let mut miss = Rng::new(12);
    for i in 0..LOOKUPS {
        let key = (if i % 2 == 0 { r.next() } else { miss.next() }) | 1;
        let mut s = slot_of(key);
        while k[s] != 0 {
            if k[s] == key {
                sum = sum.wrapping_add(w[s]);
                found += 1;
                break;
            }
            s = (s + 1) & mask;
        }
    }
    report("open-addressing", t0, sum.wrapping_mul(31).wrapping_add(found));
}

fn main() {
    let sel: u64 = std::env::args().nth(1).and_then(|s| s.parse().ok()).unwrap_or(0);
    if sel == 0 || sel == 1 { binary_search(); }
    if sel == 0 || sel == 2 { open_addressing(); }
}
