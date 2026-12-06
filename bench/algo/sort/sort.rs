// bench twin of sort.xl.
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

const N: usize = 400000;

fn fill(n: usize, seed: u64) -> Vec<u64> {
    let mut r = Rng::new(seed);
    (0..n).map(|_| r.below(1000000000)).collect()
}

fn digest(v: &[u64]) -> u64 {
    let mut sum: u64 = 0;
    for i in 0..v.len() {
        if i > 0 && v[i - 1] > v[i] {
            return 0;
        }
        sum = sum.wrapping_add(v[i].wrapping_mul(i as u64 + 1));
    }
    sum
}

fn insertion(a: &mut [u64], lo: usize, hi: usize) {
    for i in lo + 1..hi {
        let x = a[i];
        let mut j = i;
        while j > lo && a[j - 1] > x {
            a[j] = a[j - 1];
            j -= 1;
        }
        a[j] = x;
    }
}

fn quick(a: &mut [u64], lo: usize, hi: usize) {
    if hi - lo < 16 {
        insertion(a, lo, hi);
        return;
    }
    let mid = lo + (hi - lo) / 2;
    if a[mid] < a[lo] { a.swap(mid, lo); }
    if a[hi - 1] < a[lo] { a.swap(hi - 1, lo); }
    if a[hi - 1] < a[mid] { a.swap(hi - 1, mid); }
    let pivot = a[mid];
    let mut i = lo;
    let mut j = hi - 1;
    loop {
        while a[i] < pivot { i += 1; }
        while a[j] > pivot { j -= 1; }
        if i >= j { break; }
        a.swap(i, j);
        i += 1;
        j -= 1;
    }
    quick(a, lo, j + 1);
    quick(a, j + 1, hi);
}

fn merge(a: &mut [u64], t: &mut [u64], lo: usize, hi: usize) {
    if hi - lo < 2 { return; }
    let mid = lo + (hi - lo) / 2;
    merge(a, t, lo, mid);
    merge(a, t, mid, hi);
    let (mut i, mut j, mut k) = (lo, mid, lo);
    while i < mid && j < hi {
        if a[j] < a[i] {
            t[k] = a[j];
            j += 1;
        } else {
            t[k] = a[i];
            i += 1;
        }
        k += 1;
    }
    while i < mid { t[k] = a[i]; i += 1; k += 1; }
    while j < hi { t[k] = a[j]; j += 1; k += 1; }
    a[lo..hi].copy_from_slice(&t[lo..hi]);
}

fn sift_down(a: &mut [u64], start: usize, end: usize) {
    let mut root = start;
    while root * 2 + 1 < end {
        let mut child = root * 2 + 1;
        if child + 1 < end && a[child] < a[child + 1] { child += 1; }
        if a[root] >= a[child] { return; }
        a.swap(root, child);
        root = child;
    }
}

fn heap(a: &mut [u64]) {
    let n = a.len();
    let mut i = n / 2;
    while i > 0 {
        i -= 1;
        sift_down(a, i, n);
    }
    let mut end = n;
    while end > 1 {
        end -= 1;
        a.swap(0, end);
        sift_down(a, 0, end);
    }
}

fn main() {
    let mut v = fill(N, 1);
    let t0 = Instant::now();
    let n = v.len();
    quick(&mut v, 0, n);
    report("quicksort", t0, digest(&v));

    v = fill(N, 2);
    let mut buf = fill(N, 3);
    let t0 = Instant::now();
    merge(&mut v, &mut buf, 0, n);
    report("mergesort", t0, digest(&v));

    v = fill(N, 4);
    let t0 = Instant::now();
    heap(&mut v);
    report("heapsort", t0, digest(&v));

    v = fill(N / 40, 5);
    let t0 = Instant::now();
    let m = v.len();
    insertion(&mut v, 0, m);
    report("insertion", t0, digest(&v));

    v = fill(N, 6);
    let t0 = Instant::now();
    v.sort();
    report("std-sort", t0, digest(&v));
}
