// cmp twin of hash.xl.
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

const LEN: usize = 16777216;
const WORDS: usize = 4194304;
const ROUNDS: usize = 2;

fn bytes(n: usize) -> Vec<u8> {
    let mut r = Rng::new(21);
    (0..n).map(|_| (r.next() >> 56) as u8).collect()
}

fn words(n: usize) -> Vec<u64> {
    let mut r = Rng::new(22);
    (0..n).map(|_| r.next()).collect()
}

fn fnv1a(p: &[u8]) -> u64 {
    let mut h: u64 = 0xcbf29ce484222325;
    for &b in p {
        h = (h ^ b as u64).wrapping_mul(0x100000001b3);
    }
    h
}

fn crc_table() -> Vec<u32> {
    (0..256u32)
        .map(|i| {
            let mut c = i;
            for _ in 0..8 {
                c = if c & 1 != 0 { 0xedb88320 ^ (c >> 1) } else { c >> 1 };
            }
            c
        })
        .collect()
}

fn crc32(t: &[u32], p: &[u8]) -> u32 {
    let mut c: u32 = 0xffffffff;
    for &b in p {
        c = t[((c ^ b as u32) & 0xff) as usize] ^ (c >> 8);
    }
    c ^ 0xffffffff
}

fn adler32(p: &[u8]) -> u32 {
    let (mut a, mut b) = (1u32, 0u32);
    for &x in p {
        a = (a + x as u32) % 65521;
        b = (b + a) % 65521;
    }
    (b << 16) | a
}

fn djb2(p: &[u8]) -> u64 {
    let mut h: u64 = 5381;
    for &b in p {
        h = h.wrapping_mul(33).wrapping_add(b as u64);
    }
    h
}

const P1: u64 = 0x9e3779b185ebca87;
const P2: u64 = 0xc2b2ae3d27d4eb4f;

fn lane(acc: u64, w: u64) -> u64 {
    acc.wrapping_add(w.wrapping_mul(P2)).rotate_left(31).wrapping_mul(P1)
}

fn xx_words(p: &[u64]) -> u64 {
    let mut a = P1.wrapping_add(P2);
    let mut b = P2;
    let mut c = 0u64;
    let mut d = 0u64.wrapping_sub(P1);
    let mut i = 0;
    while i < p.len() {
        a = lane(a, p[i]);
        b = lane(b, p[i + 1]);
        c = lane(c, p[i + 2]);
        d = lane(d, p[i + 3]);
        i += 4;
    }
    a.rotate_left(1)
        .wrapping_add(b.rotate_left(7))
        .wrapping_add(c.rotate_left(12))
        .wrapping_add(d.rotate_left(18))
}

fn mix(x: u64) -> u64 {
    let mut z = x.wrapping_add(0x9e3779b97f4a7c15);
    z = (z ^ (z >> 30)).wrapping_mul(0xbf58476d1ce4e5b9);
    z = (z ^ (z >> 27)).wrapping_mul(0x94d049bb133111eb);
    z ^ (z >> 31)
}

fn main() {
    let sel: u64 = std::env::args().nth(1).and_then(|s| s.parse().ok()).unwrap_or(0);
    let want = |k: u64| sel == 0 || sel == k;
    if want(1) {
        let buf = bytes(LEN);
        let t0 = Instant::now();
        let mut sum = 0u64;
        for r in 0..ROUNDS {
            sum ^= fnv1a(&buf[..LEN - r]);
        }
        report("fnv1a", t0, sum);
    }
    if want(2) {
        let buf = bytes(LEN);
        let table = crc_table();
        let t0 = Instant::now();
        let mut sum = 0u64;
        for r in 0..ROUNDS {
            sum = sum.wrapping_mul(31).wrapping_add(crc32(&table, &buf[..LEN - r]) as u64);
        }
        report("crc32", t0, sum);
    }
    if want(3) {
        let buf = bytes(LEN);
        let t0 = Instant::now();
        let mut sum = 0u64;
        for r in 0..ROUNDS {
            sum = sum.wrapping_mul(31).wrapping_add(adler32(&buf[..LEN - r]) as u64);
        }
        report("adler32", t0, sum);
    }
    if want(4) {
        let buf = bytes(LEN);
        let t0 = Instant::now();
        let mut sum = 0u64;
        for r in 0..ROUNDS {
            sum ^= djb2(&buf[..LEN - r]);
        }
        report("djb2", t0, sum);
    }
    if want(5) {
        let w = words(WORDS);
        let t0 = Instant::now();
        let mut sum = 0u64;
        for r in 0..ROUNDS * 4 {
            sum = sum.wrapping_mul(31).wrapping_add(xx_words(&w[..WORDS - r * 4]));
        }
        report("xxh64-words", t0, sum);
    }
    if want(6) {
        let t0 = Instant::now();
        let mut sum = 0u64;
        for i in 0..(LEN * ROUNDS) as u64 {
            sum = sum.wrapping_add(mix(i));
        }
        report("splitmix64", t0, sum);
    }
}
