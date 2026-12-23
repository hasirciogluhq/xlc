// The Rust twin of mini.xl: the same work, written the plain way, with the same checksums.
use std::{collections::HashMap, hint::black_box, time::Instant};

struct Rng(u64);
impl Rng {
    fn next(&mut self) -> u64 {
        self.0 ^= self.0 >> 12;
        self.0 ^= self.0 << 25;
        self.0 ^= self.0 >> 27;
        self.0.wrapping_mul(0x2545F4914F6CDD1D)
    }
}

#[inline(never)]
fn fib(n: u64) -> u64 {
    if n < 2 { n } else { fib(n - 1).wrapping_add(fib(n - 2)) }
}

#[inline(never)]
fn sieve(n: usize) -> u64 {
    let mut v: Vec<u8> = Vec::new();
    v.reserve(n);
    for _ in 0..n { v.push(1) }
    let mut c = 0;
    for i in 2..n {
        if v[i] == 0 { continue }
        c += 1;
        let mut j = i * i;
        while j < n {
            v[j] = 0;
            j += i;
        }
    }
    c
}

#[inline(never)]
fn quick(a: &mut [u64], lo: i64, hi: i64) {
    if lo >= hi { return }
    let p = a[((lo + hi) / 2) as usize];
    let (mut i, mut j) = (lo, hi);
    while i <= j {
        while a[i as usize] < p { i += 1 }
        while a[j as usize] > p { j -= 1 }
        if i <= j {
            a.swap(i as usize, j as usize);
            i += 1;
            j -= 1;
        }
    }
    quick(a, lo, j);
    quick(a, i, hi);
}

#[inline(never)]
fn insertion(a: &mut [u64]) {
    for i in 1..a.len() {
        let x = a[i];
        let mut j = i;
        while j > 0 && a[j - 1] > x {
            a[j] = a[j - 1];
            j -= 1;
        }
        a[j] = x;
    }
}

#[inline(never)]
fn matmul(a: &[f64], b: &[f64], c: &mut [f64], n: usize) {
    for i in 0..n {
        for j in 0..n {
            let mut s = 0.0;
            for k in 0..n { s += a[i * n + k] * b[k * n + j] }
            c[i * n + j] = s;
        }
    }
}

#[inline(never)]
fn collatz(n: u64) -> u64 {
    let mut best = 0;
    for i in 1..n {
        let (mut x, mut s) = (i, 0);
        while x != 1 {
            x = if x % 2 == 0 { x / 2 } else { x * 3 + 1 };
            s += 1;
        }
        if s > best { best = s }
    }
    best
}

#[inline(never)]
fn widths(n: u64) -> u64 {
    let (mut a, mut d, mut sum) = (1u8, 9u32, 0u64);
    for i in 1..n {
        a = a.wrapping_mul(5).wrapping_add(i as u8);
        let b = ((i as i32 % 4001) - 2000) as i16;
        let c = (b as i32) * 3 / 7;
        d ^= (i as u32) << ((i % 13) as u32);
        sum = sum.wrapping_add(a as u64 + (c + 5000) as u64 + d as u64 % (i % 97 + 1) + i / 1000);
    }
    sum
}

fn filled(n: usize) -> Vec<u64> {
    let mut r = Rng(7);
    let mut v = Vec::new();
    for _ in 0..n { v.push(r.next()) }
    v
}

fn digest(v: &[u64]) -> u64 {
    v.iter().fold(14695981039346656037, |h, x| (h ^ x).wrapping_mul(1099511628211))
}

const GRID: usize = 400;

// Values 0 to n - 1, n at most 256.
fn letters(count: usize, n: u64) -> Vec<u8> {
    let mut r = Rng(11);
    (0..count).map(|_| ((r.next() >> 40) % n) as u8).collect()
}

#[inline(never)]
fn occurrences(s: &[u8], p: &[u8]) -> u64 {
    let mut count = 0;
    for i in 0..s.len() - p.len() + 1 {
        let mut j = 0;
        while j < p.len() && s[i + j] == p[j] { j += 1 }
        if j == p.len() { count += i as u64 }
    }
    count
}

fn crc_table() -> Vec<u32> {
    (0..256u32).map(|i| (0..8).fold(i, |c, _| if c & 1 != 0 { 0xedb88320 ^ (c >> 1) } else { c >> 1 })).collect()
}

#[inline(never)]
fn crc32(t: &[u32], p: &[u8]) -> u32 {
    let mut c = 0xffffffffu32;
    for &b in p { c = t[((c ^ b as u32) & 0xff) as usize] ^ (c >> 8) }
    c ^ 0xffffffff
}

#[inline(never)]
fn lcs(a: &[u8], b: &[u8], row: &mut [u32]) -> u64 {
    for i in 0..a.len() {
        let mut diagonal = 0;
        for j in 0..b.len() {
            let up = row[j + 1];
            if a[i] == b[j] { row[j + 1] = diagonal + 1 } else if row[j] > up { row[j + 1] = row[j] }
            diagonal = up;
        }
    }
    row[b.len()] as u64
}

// Steps from the corner over the cells whose wall is not 0; the sum of the distances.
#[inline(never)]
fn bfs(wall: &[u8], dist: &mut [u32], queue: &mut [u32]) -> u64 {
    let (mut head, mut tail, mut sum) = (0, 1, 0u64);
    queue[0] = 0;
    dist[0] = 1;
    while head < tail {
        let at = queue[head] as usize;
        head += 1;
        let d = dist[at];
        sum += d as u64;
        let (x, y) = (at % GRID, at / GRID);
        for k in 0..4 {
            let mut to = at;
            if k == 0 && x > 0 { to = at - 1 }
            if k == 1 && x + 1 < GRID { to = at + 1 }
            if k == 2 && y > 0 { to = at - GRID }
            if k == 3 && y + 1 < GRID { to = at + GRID }
            if dist[to] == 0 && wall[to] != 0 {
                dist[to] = d + 1;
                queue[tail] = to as u32;
                tail += 1;
            }
        }
    }
    sum
}

#[inline(never)]
fn lookups(v: &[u64], probes: u64) -> u64 {
    let mut sum = 0;
    for i in 0..probes {
        let key = i * 7919 % 300000;
        let (mut lo, mut hi) = (0, v.len());
        while lo < hi {
            let mid = (lo + hi) / 2;
            if v[mid] < key { lo = mid + 1 } else { hi = mid }
        }
        sum += lo as u64;
    }
    sum
}

// One cycle through all of 0 to n - 1, in random order.
fn ring(n: usize) -> Vec<u32> {
    let mut r = Rng(13);
    let mut v: Vec<u32> = (0..n as u32).collect();
    for i in (1..n).rev() { v.swap(i, (r.next() >> 20) as usize % i) }
    v
}

fn report(name: &str, t: Instant, sum: u64) {
    println!("case {} {} {}", name, t.elapsed().as_nanos(), sum);
}

fn main() {
    let only: usize = std::env::args().nth(1).and_then(|s| s.parse().ok()).unwrap_or(0);
    let on = |k: usize| only == 0 || only == k;
    if on(1) { let t = Instant::now(); let r = fib(black_box(30)); report("calls/fib", t, r) }
    if on(2) { let t = Instant::now(); let r = sieve(black_box(2000000)); report("primes/sieve", t, r) }
    if on(3) { let mut v = filled(150000); let t = Instant::now(); quick(&mut v, 0, 149999); report("sort/quick", t, digest(&v)) }
    if on(4) { let mut v = filled(5000); let t = Instant::now(); insertion(&mut v); report("sort/insertion", t, digest(&v)) }
    if on(5) {
        let n = black_box(150usize);
        let (mut a, mut b, mut c) = (vec![], vec![], vec![]);
        for i in 0..n * n { a.push((i % 1000) as f64); b.push((i % 7) as f64); c.push(0.0) }
        let t = Instant::now();
        matmul(&a, &b, &mut c, n);
        report("numeric/matmul", t, c[500] as u64);
    }
    if on(6) { let t = Instant::now(); let r = collatz(black_box(60000)); report("loops/collatz", t, r) }
    if on(7) { let t = Instant::now(); let r = widths(black_box(2000000)); report("ints/widths", t, r) }
    if on(8) {
        let t = Instant::now();
        let mut m: HashMap<u64, u64> = HashMap::new();
        for i in 0..60000u64 { m.insert(i * 7919, i); }
        let mut sum = 0;
        for i in 0..120000u64 { if let Some(g) = m.get(&(i * 7919)) { sum += *g } }
        report("hashmap/put-get", t, sum);
    }
    if on(9) {
        let t = Instant::now();
        let mut w: Vec<u64> = Vec::new();
        for i in 0..1000000u64 { w.push(i * 3) }
        let q = black_box(&w).clone();
        report("vec/push-clone", t, digest(&q));
    }
    if on(10) {
        let t = Instant::now();
        let mut s = String::new();
        for _ in 0..500000 { s.push_str(black_box("ab")) }
        report("strings/append", t, s.len() as u64);
    }
    if on(11) { let (v, p) = (letters(1000000, 4), letters(6, 4)); let t = Instant::now(); let r = occurrences(&v, &p); report("strings/search", t, r) }
    if on(12) { let (v, tab) = (letters(1000000, 256), crc_table()); let t = Instant::now(); let r = crc32(&tab, &v); report("hash/crc32", t, r as u64) }
    if on(13) {
        let v = letters(3000, 4);
        let mut row = vec![0u32; 1501];
        let t = Instant::now();
        let r = lcs(&v[..1500], &v[1500..], &mut row);
        report("dp/lcs", t, r);
    }
    if on(14) {
        let wall = letters(GRID * GRID, 8);
        let (mut dist, mut queue) = (vec![0u32; GRID * GRID], vec![0u32; GRID * GRID]);
        let t = Instant::now();
        let r = bfs(&wall, &mut dist, &mut queue);
        report("graph/bfs", t, r);
    }
    if on(15) { let v: Vec<u64> = (0..100000).map(|i| i * 3).collect(); let t = Instant::now(); let r = lookups(&v, 150000); report("search/binary", t, r) }
    if on(16) {
        let v = ring(65536);
        let t = Instant::now();
        let (mut at, mut sum) = (0u32, 0u64);
        for _ in 0..1000000 {
            at = v[at as usize];
            sum += at as u64;
        }
        report("memory/chase", t, sum);
    }
}
