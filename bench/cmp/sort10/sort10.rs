// cmp twin of sort10.xl.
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

const N: usize = 1000000;
const NS: usize = 10000;

fn fill(n: usize, seed: u64) -> Vec<u64> {
    let mut r = Rng::new(seed);
    (0..n).map(|_| r.below(1000000000)).collect()
}

fn digest(v: &[u64]) -> u64 {
    let mut sum: u64 = 0;
    for i in 0..v.len() {
        if i > 0 && v[i - 1] > v[i] { return 0; }
        sum = sum.wrapping_add(v[i].wrapping_mul(i as u64 + 1));
    }
    sum
}

fn bubble(a: &mut [u64]) {
    let mut end = a.len();
    while end > 1 {
        let mut swapped = false;
        for i in 1..end {
            if a[i - 1] > a[i] {
                a.swap(i - 1, i);
                swapped = true;
            }
        }
        if !swapped { return; }
        end -= 1;
    }
}

fn selection(a: &mut [u64]) {
    let n = a.len();
    for i in 0..n {
        let mut m = i;
        for j in i + 1..n {
            if a[j] < a[m] { m = j; }
        }
        a.swap(i, m);
    }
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

fn shell(a: &mut [u64]) {
    let n = a.len();
    let mut h = 1usize;
    while h < n / 3 { h = h * 3 + 1; }
    while h >= 1 {
        for i in h..n {
            let x = a[i];
            let mut j = i;
            while j >= h && a[j - h] > x {
                a[j] = a[j - h];
                j -= h;
            }
            a[j] = x;
        }
        h /= 3;
    }
}

fn comb(a: &mut [u64]) {
    let n = a.len();
    let mut gap = n;
    let mut sorted = false;
    while !sorted {
        gap = gap * 10 / 13;
        if gap <= 1 {
            gap = 1;
            sorted = true;
        }
        for i in 0..n - gap {
            if a[i] > a[i + gap] {
                a.swap(i, i + gap);
                sorted = false;
            }
        }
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

fn radix(a: &mut [u64], t: &mut [u64]) {
    let n = a.len();
    let mut cnt = vec![0usize; 256];
    let mut shift = 0;
    let mut from_a = true;
    while shift < 32 {
        let (src, dst): (&mut [u64], &mut [u64]) = if from_a { (&mut *a, &mut *t) } else { (&mut *t, &mut *a) };
        for c in cnt.iter_mut() { *c = 0; }
        for i in 0..n { cnt[((src[i] >> shift) & 0xff) as usize] += 1; }
        let mut pos = 0;
        for i in 0..256 {
            let c = cnt[i];
            cnt[i] = pos;
            pos += c;
        }
        for i in 0..n {
            let d = ((src[i] >> shift) & 0xff) as usize;
            dst[cnt[d]] = src[i];
            cnt[d] += 1;
        }
        from_a = !from_a;
        shift += 8;
    }
}

fn main() {
    let sel: u64 = std::env::args().nth(1).and_then(|s| s.parse().ok()).unwrap_or(0);
    let want = |k: u64| sel == 0 || sel == k;
    if want(1) {
        let mut v = fill(NS, 1);
        let t0 = Instant::now();
        bubble(&mut v);
        report("bubble", t0, digest(&v));
    }
    if want(2) {
        let mut v = fill(NS, 2);
        let t0 = Instant::now();
        selection(&mut v);
        report("selection", t0, digest(&v));
    }
    if want(3) {
        let mut v = fill(NS, 3);
        let t0 = Instant::now();
        let n = v.len();
        insertion(&mut v, 0, n);
        report("insertion", t0, digest(&v));
    }
    if want(4) {
        let mut v = fill(N, 4);
        let t0 = Instant::now();
        shell(&mut v);
        report("shell", t0, digest(&v));
    }
    if want(5) {
        let mut v = fill(N, 5);
        let t0 = Instant::now();
        comb(&mut v);
        report("comb", t0, digest(&v));
    }
    if want(6) {
        let mut v = fill(N, 6);
        let t0 = Instant::now();
        let n = v.len();
        quick(&mut v, 0, n);
        report("quick", t0, digest(&v));
    }
    if want(7) {
        let mut v = fill(N, 7);
        let mut buf = fill(N, 70);
        let t0 = Instant::now();
        let n = v.len();
        merge(&mut v, &mut buf, 0, n);
        report("merge", t0, digest(&v));
    }
    if want(8) {
        let mut v = fill(N, 8);
        let t0 = Instant::now();
        heap(&mut v);
        report("heap", t0, digest(&v));
    }
    if want(9) {
        let mut v = fill(N, 9);
        let mut buf = fill(N, 90);
        let t0 = Instant::now();
        radix(&mut v, &mut buf);
        report("radix", t0, digest(&v));
    }
    if want(10) {
        let mut v = fill(N, 10);
        let t0 = Instant::now();
        v.sort();
        report("std-sort", t0, digest(&v));
    }
}
