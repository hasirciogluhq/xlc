// cmp twin of fileio.xl.
use std::fs::{self, File};
use std::io::{Read, Write};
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

fn report(name: &str, start: Instant, sum: u64) {
    bench::report(name, start, sum);
}

const CHUNK: usize = 65536;
const CHUNKS: usize = 2048;
const SMALL_FILES: usize = 2000;
const SMALL_SIZE: usize = 1024;
const SMALL_WRITES: usize = 100000;
const RECORD: usize = 64;
const LINES: usize = 2000000;

fn pattern(i: usize) -> u64 {
    (i as u64).wrapping_mul(0x9e3779b97f4a7c15)
}

fn fnv_words(h: u64, p: &[u8]) -> u64 {
    let mut x = h;
    for i in 0..p.len() / 8 {
        let w = u64::from_le_bytes(p[i * 8..i * 8 + 8].try_into().unwrap());
        x = (x ^ w).wrapping_mul(0x100000001b3);
    }
    x
}

fn write_all(f: &mut File, p: &[u8]) -> u64 {
    let mut done = 0;
    while done < p.len() {
        match f.write(&p[done..]) {
            Ok(w) if w > 0 => done += w,
            _ => return done as u64,
        }
    }
    done as u64
}

fn read_full(f: &mut File, p: &mut [u8]) -> usize {
    let mut got = 0;
    while got < p.len() {
        match f.read(&mut p[got..]) {
            Ok(r) if r > 0 => got += r,
            _ => return got,
        }
    }
    got
}

fn chunk(first: usize) -> Vec<u8> {
    let mut p = vec![0u8; CHUNK];
    for i in 0..CHUNK / 8 {
        p[i * 8..i * 8 + 8].copy_from_slice(&pattern(first + i).to_le_bytes());
    }
    p
}

fn write_seq(path: &str, buf: &mut [u8]) -> u64 {
    let mut f = File::create(path).unwrap();
    let mut total: u64 = 0;
    for k in 0..CHUNKS {
        buf[0..8].copy_from_slice(&(k as u64).to_le_bytes());
        total += write_all(&mut f, buf);
    }
    total
}

fn write_seq_case() {
    let path = "seq-w.tmp";
    let mut buf = chunk(0);
    let t0 = Instant::now();
    let total = write_seq(path, &mut buf);
    let sum = total.wrapping_add(fnv_words(0xcbf29ce484222325, &buf));
    report("write-seq", t0, sum);
    fs::remove_file(path).unwrap();
}

fn read_seq_case() {
    let path = "seq-r.tmp";
    let mut buf = chunk(0);
    write_seq(path, &mut buf);
    let t0 = Instant::now();
    let mut f = File::open(path).unwrap();
    let mut h: u64 = 0xcbf29ce484222325;
    let mut total: u64 = 0;
    loop {
        let n = read_full(&mut f, &mut buf);
        if n == 0 { break; }
        h = fnv_words(h, &buf[..n - n % 8]);
        total += n as u64;
    }
    drop(f);
    report("read-seq", t0, h.wrapping_add(total));
    fs::remove_file(path).unwrap();
}

fn small_files_case() {
    let mut buf = chunk(7);
    let t0 = Instant::now();
    let mut total: u64 = 0;
    for i in 0..SMALL_FILES {
        let mut f = File::create(format!("small-{}.tmp", i)).unwrap();
        buf[0] = i as u8;
        total += write_all(&mut f, &buf[..SMALL_SIZE]);
    }
    let mut removed: u64 = 0;
    for i in 0..SMALL_FILES {
        if fs::remove_file(format!("small-{}.tmp", i)).is_ok() { removed += 1; }
    }
    report("small-files", t0, total * 1000 + removed);
}

fn small_writes_case() {
    let path = "writes.tmp";
    let mut buf = chunk(11);
    let t0 = Instant::now();
    let mut f = File::create(path).unwrap();
    let mut total: u64 = 0;
    for i in 0..SMALL_WRITES {
        buf[0] = i as u8;
        total += write_all(&mut f, &buf[..RECORD]);
    }
    drop(f);
    report("small-writes", t0, total.wrapping_add(fnv_words(0xcbf29ce484222325, &buf[..RECORD])));
    fs::remove_file(path).unwrap();
}

fn lines_case() {
    let path = "lines.tmp";
    let mut r = Rng::new(9);
    let nums: Vec<u64> = (0..LINES).map(|_| r.below(1000000000000)).collect();
    let mut buf = vec![0u8; CHUNK];
    let t0 = Instant::now();
    let mut f = File::create(path).unwrap();
    let mut written: u64 = 0;
    let mut used = 0;
    let mut digits = [0u8; 24];
    for i in 0..LINES {
        if used + 24 > CHUNK {
            written += write_all(&mut f, &buf[..used]);
            used = 0;
        }
        let mut v = nums[i];
        let mut d = 0;
        loop {
            digits[d] = b'0' + (v % 10) as u8;
            d += 1;
            v /= 10;
            if v == 0 { break; }
        }
        while d > 0 {
            d -= 1;
            buf[used] = digits[d];
            used += 1;
        }
        buf[used] = b'\n';
        used += 1;
    }
    written += write_all(&mut f, &buf[..used]);
    drop(f);
    let mut sum: u64 = 0;
    let mut count: u64 = 0;
    let mut f = File::open(path).unwrap();
    let mut cur: u64 = 0;
    loop {
        let n = match f.read(&mut buf) {
            Ok(n) if n > 0 => n,
            _ => break,
        };
        for i in 0..n {
            let c = buf[i];
            if c == b'\n' {
                sum = sum.wrapping_add(cur);
                count += 1;
                cur = 0;
            } else {
                cur = cur * 10 + (c - b'0') as u64;
            }
        }
    }
    drop(f);
    report("lines", t0, sum.wrapping_add(count).wrapping_add(written));
    fs::remove_file(path).unwrap();
}

fn main() {
    let sel: u64 = std::env::args().nth(1).and_then(|s| s.parse().ok()).unwrap_or(0);
    let want = |k: u64| sel == 0 || sel == k;
    if want(1) { write_seq_case(); }
    if want(2) { read_seq_case(); }
    if want(3) { small_files_case(); }
    if want(4) { small_writes_case(); }
    if want(5) { lines_case(); }
}
