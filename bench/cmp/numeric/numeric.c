// cmp twin of numeric.xl.
#include "../../lib/bench/bench.h"

// No fused multiply-add: mandelbrot must round as the other twins do.
#pragma STDC FP_CONTRACT OFF

#define N ((usize)256)

static void mat_f64(void) {
    f64 *a = alloc(N * N * sizeof *a);
    f64 *b = alloc(N * N * sizeof *b);
    f64 *c = alloc(N * N * sizeof *c);
    for (usize i = 0; i < N; i++) {
        for (usize j = 0; j < N; j++) {
            a[i * N + j] = (f64)((i * j) % 7) * 0.25;
            b[i * N + j] = (f64)((i + 2 * j) % 5) * 0.5;
            c[i * N + j] = 0.0;
        }
    }
    Mark t0 = mark_now();
    for (usize i = 0; i < N; i++) {
        for (usize k = 0; k < N; k++) {
            f64 x = a[i * N + k];
            for (usize j = 0; j < N; j++) c[i * N + j] += x * b[k * N + j];
        }
    }
    f64 sum = 0.0;
    for (usize i = 0; i < N * N; i++) sum += c[i];
    report("matmul-f64", t0, (u64)(i64)(sum * 4.0));
    free(c);
    free(b);
    free(a);
}

static void mat_u64(void) {
    u64 *a = alloc(N * N * sizeof *a);
    u64 *b = alloc(N * N * sizeof *b);
    u64 *c = alloc(N * N * sizeof *c);
    for (usize i = 0; i < N; i++) {
        for (usize j = 0; j < N; j++) {
            a[i * N + j] = i * 31 + j * 17;
            b[i * N + j] = i * 13 + j * 7 + 5;
            c[i * N + j] = 0;
        }
    }
    Mark t0 = mark_now();
    for (usize i = 0; i < N; i++) {
        for (usize k = 0; k < N; k++) {
            u64 x = a[i * N + k];
            for (usize j = 0; j < N; j++) c[i * N + j] += x * b[k * N + j];
        }
    }
    u64 sum = 0;
    for (usize i = 0; i < N * N; i++) sum = sum * 31 + c[i];
    report("matmul-u64", t0, sum);
    free(c);
    free(b);
    free(a);
}

static void mandelbrot(void) {
    usize w = 600;
    usize h = 400;
    Mark t0 = mark_now();
    u64 total = 0;
    for (usize y = 0; y < h; y++) {
        f64 ci = ((f64)y / (f64)h) * 2.0 - 1.0;
        for (usize x = 0; x < w; x++) {
            f64 cr = ((f64)x / (f64)w) * 3.0 - 2.0;
            f64 zr = 0.0;
            f64 zi = 0.0;
            u64 it = 0;
            while (it < 200 && zr * zr + zi * zi <= 4.0) {
                f64 t = zr * zr - zi * zi + cr;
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
    u64 sel = selected(argc, argv);
    if (want(sel, 1)) mat_f64();
    if (want(sel, 2)) mat_u64();
    if (want(sel, 3)) mandelbrot();
    return 0;
}
