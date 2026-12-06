// bench twin of numeric.xl.
#[path = "../../lib/bench/bench.rs"] mod bench; use bench::Instant;

fn report(name: &str, start: Instant, sum: u64) {
    bench::report(name, start, sum);
}

const N: usize = 256;

fn mat_f64() {
    let mut a = Vec::new();
    let mut b = Vec::new();
    for i in 0..N {
        for j in 0..N {
            a.push(((i * j) % 7) as f64 * 0.25);
            b.push(((i + 2 * j) % 5) as f64 * 0.5);
        }
    }
    let mut c = vec![0.0f64; N * N];
    let t0 = Instant::now();
    for i in 0..N {
        for k in 0..N {
            let x = a[i * N + k];
            for j in 0..N {
                c[i * N + j] = c[i * N + j] + x * b[k * N + j];
            }
        }
    }
    let mut sum: f64 = 0.0;
    for &v in &c {
        sum = sum + v;
    }
    report("matmul-f64", t0, (sum * 4.0) as i64 as u64);
}

fn mat_u64() {
    let mut a = Vec::new();
    let mut b = Vec::new();
    for i in 0..N {
        for j in 0..N {
            a.push((i * 31 + j * 17) as u64);
            b.push((i * 13 + j * 7 + 5) as u64);
        }
    }
    let mut c = vec![0u64; N * N];
    let t0 = Instant::now();
    for i in 0..N {
        for k in 0..N {
            let x = a[i * N + k];
            for j in 0..N {
                c[i * N + j] = c[i * N + j].wrapping_add(x.wrapping_mul(b[k * N + j]));
            }
        }
    }
    let mut sum: u64 = 0;
    for &v in &c {
        sum = sum.wrapping_mul(31).wrapping_add(v);
    }
    report("matmul-u64", t0, sum);
}

fn mandelbrot() {
    let (w, h) = (600usize, 400usize);
    let t0 = Instant::now();
    let mut total: u64 = 0;
    for y in 0..h {
        let ci = (y as f64 / h as f64) * 2.0 - 1.0;
        for x in 0..w {
            let cr = (x as f64 / w as f64) * 3.0 - 2.0;
            let mut zr: f64 = 0.0;
            let mut zi: f64 = 0.0;
            let mut it: u64 = 0;
            while it < 200 && zr * zr + zi * zi <= 4.0 {
                let t = zr * zr - zi * zi + cr;
                zi = 2.0 * zr * zi + ci;
                zr = t;
                it += 1;
            }
            total += it;
        }
    }
    report("mandelbrot", t0, total);
}

fn main() {
    let sel: u64 = std::env::args().nth(1).and_then(|s| s.parse().ok()).unwrap_or(0);
    if sel == 0 || sel == 1 { mat_f64(); }
    if sel == 0 || sel == 2 { mat_u64(); }
    if sel == 0 || sel == 3 { mandelbrot(); }
}
