// cmp twin of vec.xl.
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

const BIG: usize = 20000000;
const MID: usize = 10000000;
const SUM_PASSES: usize = 5;
const REVERSE_PASSES: usize = 11;
const CLONE_PASSES: usize = 10;
const STRUCTS: usize = 5000000;
const FRONT: usize = 30000;
const PIECES: usize = 20000000;
const POPS: usize = 40000000;

struct Item {
    a: u64,
    b: u32,
    c: u32,
}

fn filled(n: usize, seed: u64) -> Vec<u64> {
    let mut r = Rng::new(seed);
    let mut v = Vec::with_capacity(n);
    for _ in 0..n {
        v.push(r.next());
    }
    v
}

fn digest(v: &Vec<u64>) -> u64 {
    let mut sum = v.len() as u64;
    let mut i = 0;
    while i < v.len() {
        sum = sum.wrapping_add(v[i].wrapping_mul(i as u64 + 1));
        i += 997;
    }
    sum
}

fn main() {
    let sel: u64 = std::env::args().nth(1).and_then(|s| s.parse().ok()).unwrap_or(0);
    let want = |k: u64| sel == 0 || sel == k;
    if want(1) {
        let t0 = Instant::now();
        let mut v = Vec::new();
        for i in 0..BIG {
            v.push(i as u64 * 3);
        }
        report("push-grow", t0, digest(&v));
    }
    if want(2) {
        let t0 = Instant::now();
        let mut v = Vec::new();
        v.reserve(BIG);
        for i in 0..BIG {
            v.push(i as u64 * 3);
        }
        report("push-reserved", t0, digest(&v));
    }
    if want(3) {
        let v = filled(BIG, 3);
        let t0 = Instant::now();
        let mut sum: u64 = 0;
        for pass in 0..SUM_PASSES {
            for i in 0..v.len() {
                sum = sum.wrapping_add(v[i] ^ pass as u64);
            }
        }
        report("index-sum", t0, sum);
    }
    if want(4) {
        let mut v = filled(POPS, 4);
        let t0 = Instant::now();
        let mut sum: u64 = 0;
        while let Some(x) = v.pop() {
            sum = sum.wrapping_add(x);
        }
        report("pop-all", t0, sum);
    }
    if want(5) {
        let mut v = filled(MID, 5);
        let t0 = Instant::now();
        for _ in 0..REVERSE_PASSES {
            v.reverse();
        }
        report("reverse", t0, digest(&v));
    }
    if want(6) {
        let v = filled(MID, 6);
        let t0 = Instant::now();
        let mut sum: u64 = 0;
        for pass in 0..CLONE_PASSES {
            let c = v.clone();
            sum = sum.wrapping_add(c[pass * 1000]).wrapping_add(c[c.len() - 1 - pass]);
        }
        report("clone", t0, sum);
    }
    if want(7) {
        let t0 = Instant::now();
        let mut v = Vec::new();
        for i in 0..STRUCTS {
            let x = i as u64;
            v.push(Item { a: x * 7, b: x as u32 ^ 0x5555, c: (x >> 3) as u32 });
        }
        let mut sum: u64 = 0;
        for i in 0..v.len() {
            let it = &v[i];
            sum = sum.wrapping_add(it.a + it.b as u64 * 3 + it.c as u64);
        }
        report("struct-vec", t0, sum);
    }
    if want(8) {
        let t0 = Instant::now();
        let mut v = Vec::new();
        for i in 0..FRONT {
            v.insert(0, i as u64 * 5 + 1);
        }
        report("insert-front", t0, digest(&v));
    }
    if want(9) {
        let t0 = Instant::now();
        let mut s = String::new();
        for i in 0..PIECES {
            match i % 4 {
                0 => s.push_str("ab"),
                1 => s.push_str("xyz"),
                2 => s.push_str("hello"),
                _ => s.push('x'),
            }
        }
        let text = s.as_bytes();
        let mut count: u64 = 0;
        for i in 0..text.len() {
            if text[i] == b'x' {
                count += 1;
            }
        }
        report("string-build", t0, count * 1000003 + text.len() as u64);
    }
}
