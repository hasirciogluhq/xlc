// bench twin of primes.xl.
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

const LIMIT: usize = 20000000;

fn sieve() {
    let t0 = Instant::now();
    let mut s = vec![1u8; LIMIT + 1];
    s[0] = 0;
    s[1] = 0;
    let mut i = 2;
    while i * i <= LIMIT {
        if s[i] != 0 {
            let mut j = i * i;
            while j <= LIMIT {
                s[j] = 0;
                j += i;
            }
        }
        i += 1;
    }
    let mut count: u64 = 0;
    let mut sum: u64 = 0;
    for k in 0..LIMIT + 1 {
        if s[k] != 0 {
            count += 1;
            sum += k as u64;
        }
    }
    report("sieve", t0, sum.wrapping_mul(31).wrapping_add(count));
}

fn pow_mod(a: u64, e: u64, m: u64) -> u64 {
    let mut r: u64 = 1;
    let mut b = a % m;
    let mut x = e;
    while x > 0 {
        if x & 1 != 0 {
            r = r * b % m;
        }
        b = b * b % m;
        x >>= 1;
    }
    r
}

fn witness(a: u64, n: u64, d: u64, s: u64) -> bool {
    let mut x = pow_mod(a, d, n);
    if x == 1 || x == n - 1 {
        return false;
    }
    for _ in 1..s {
        x = x * x % n;
        if x == n - 1 {
            return false;
        }
    }
    true
}

fn is_prime(n: u64) -> bool {
    if n < 2 { return false; }
    if n % 2 == 0 { return n == 2; }
    let mut d = n - 1;
    let mut s: u64 = 0;
    while d % 2 == 0 {
        d /= 2;
        s += 1;
    }
    if n != 2 && n != 7 && n != 61 {
        if witness(2, n, d, s) || witness(7, n, d, s) || witness(61, n, d, s) {
            return false;
        }
    }
    true
}

fn miller_rabin() {
    let t0 = Instant::now();
    let mut count: u64 = 0;
    let mut sum: u64 = 0;
    let mut n: u64 = 1000000001;
    for _ in 0..400000 {
        if is_prime(n) {
            count += 1;
            sum = sum.wrapping_add(n);
        }
        n += 2;
    }
    report("miller-rabin", t0, sum.wrapping_mul(31).wrapping_add(count));
}

fn gcd(a: u64, b: u64) -> u64 {
    let (mut x, mut y) = (a, b);
    while y != 0 {
        let t = x % y;
        x = y;
        y = t;
    }
    x
}

fn gcds() {
    let mut r = Rng::new(31);
    let t0 = Instant::now();
    let mut sum: u64 = 0;
    for _ in 0..3000000 {
        let a = r.below(1000000000) + 1;
        let b = r.below(1000000000) + 1;
        sum = sum.wrapping_add(gcd(a, b));
    }
    report("gcd", t0, sum);
}

fn main() {
    let sel: u64 = std::env::args().nth(1).and_then(|s| s.parse().ok()).unwrap_or(0);
    if sel == 0 || sel == 1 { sieve(); }
    if sel == 0 || sel == 2 { miller_rabin(); }
    if sel == 0 || sel == 3 { gcds(); }
}
