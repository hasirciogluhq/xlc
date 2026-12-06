// bench twin of hash.xl.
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
}

fn report(name: &str, start: Instant, sum: u64) {
    bench::report(name, start, sum);
}

const LEN: usize = 4194304;
const ROUNDS: usize = 4;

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
    let mut a: u32 = 1;
    let mut b: u32 = 0;
    for &x in p {
        a = (a + x as u32) % 65521;
        b = (b + a) % 65521;
    }
    (b << 16) | a
}

fn mix(x: u64) -> u64 {
    let mut z = x.wrapping_add(0x9e3779b97f4a7c15);
    z = (z ^ (z >> 30)).wrapping_mul(0xbf58476d1ce4e5b9);
    z = (z ^ (z >> 27)).wrapping_mul(0x94d049bb133111eb);
    z ^ (z >> 31)
}

fn main() {
    let mut r = Rng::new(21);
    let buf: Vec<u8> = (0..LEN).map(|_| (r.next() >> 56) as u8).collect();

    let t0 = Instant::now();
    let mut sum: u64 = 0;
    for k in 0..ROUNDS {
        sum ^= fnv1a(&buf[..LEN - k]);
    }
    report("fnv1a", t0, sum);

    let table = crc_table();
    let t0 = Instant::now();
    sum = 0;
    for k in 0..ROUNDS {
        sum = sum.wrapping_mul(31).wrapping_add(crc32(&table, &buf[..LEN - k]) as u64);
    }
    report("crc32", t0, sum);

    let t0 = Instant::now();
    sum = 0;
    for k in 0..ROUNDS {
        sum = sum.wrapping_mul(31).wrapping_add(adler32(&buf[..LEN - k]) as u64);
    }
    report("adler32", t0, sum);

    let t0 = Instant::now();
    sum = 0;
    for i in 0..(LEN * ROUNDS) as u64 {
        sum = sum.wrapping_add(mix(i));
    }
    report("splitmix", t0, sum);
}
