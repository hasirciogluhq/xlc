// cmp twin of numeric.xl.
#include "../../lib/bench/bench.h"

#include <vector>

// No fused multiply-add: mandelbrot must round as the other twins do.
#pragma STDC FP_CONTRACT OFF

constexpr usize N = 256;

/// c += a * b, for N by N matrices in row order.
template <typename T>
static void matmul(const std::vector<T> &a, const std::vector<T> &b, std::vector<T> &c) {
    for (usize i = 0; i < N; i++) {
        for (usize k = 0; k < N; k++) {
            const T x = a[i * N + k];
            for (usize j = 0; j < N; j++) c[i * N + j] += x * b[k * N + j];
        }
    }
}

static void mat_f64() {
    std::vector<f64> a;
    std::vector<f64> b;
    for (usize i = 0; i < N; i++) {
        for (usize j = 0; j < N; j++) {
            a.push_back(static_cast<f64>((i * j) % 7) * 0.25);
            b.push_back(static_cast<f64>((i + 2 * j) % 5) * 0.5);
        }
    }
    std::vector<f64> c(N * N);
    const Mark t0 = mark_now();
    matmul(a, b, c);
    f64 sum = 0.0;
    for (const f64 v : c) sum += v;
    report("matmul-f64", t0, static_cast<u64>(static_cast<i64>(sum * 4.0)));
}

static void mat_u64() {
    std::vector<u64> a;
    std::vector<u64> b;
    for (usize i = 0; i < N; i++) {
        for (usize j = 0; j < N; j++) {
            a.push_back(i * 31 + j * 17);
            b.push_back(i * 13 + j * 7 + 5);
        }
    }
    std::vector<u64> c(N * N);
    const Mark t0 = mark_now();
    matmul(a, b, c);
    u64 sum = 0;
    for (const u64 v : c) sum = sum * 31 + v;
    report("matmul-u64", t0, sum);
}

static void mandelbrot() {
    const usize w = 600;
    const usize h = 400;
    const Mark t0 = mark_now();
    u64 total = 0;
    for (usize y = 0; y < h; y++) {
        const f64 ci = (static_cast<f64>(y) / static_cast<f64>(h)) * 2.0 - 1.0;
        for (usize x = 0; x < w; x++) {
            const f64 cr = (static_cast<f64>(x) / static_cast<f64>(w)) * 3.0 - 2.0;
            f64 zr = 0.0;
            f64 zi = 0.0;
            u64 it = 0;
            while (it < 200 && zr * zr + zi * zi <= 4.0) {
                const f64 t = zr * zr - zi * zi + cr;
                zi = 2.0 * zr * zi + ci;
                zr = t;
                it++;
            }
            total += it;
        }
    }
    report("mandelbrot", t0, total);
}

int main(int argc, char **argv) {
    const u64 sel = selected(argc, argv);
    if (want(sel, 1)) mat_f64();
    if (want(sel, 2)) mat_u64();
    if (want(sel, 3)) mandelbrot();
}
