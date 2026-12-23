# cmp twin of numeric.xl.
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../lib/bench"))
from bench import M64, mark_now, report, selected, want

N = 256


def matmul(a, b, c, n):
    """c += a * b, for n by n matrices in row order. The u64 entries stay far below 2^64."""
    for i in range(n):
        row = i * n
        for k in range(n):
            x = a[row + k]
            other = k * n
            for j in range(n):
                c[row + j] += x * b[other + j]


def mat_f64():
    a = [((i * j) % 7) * 0.25 for i in range(N) for j in range(N)]
    b = [((i + 2 * j) % 5) * 0.5 for i in range(N) for j in range(N)]
    c = [0.0] * (N * N)
    t0 = mark_now()
    matmul(a, b, c, N)
    total = 0.0
    for v in c:
        total += v
    report("matmul-f64", t0, int(total * 4.0))


def mat_u64():
    a = [i * 31 + j * 17 for i in range(N) for j in range(N)]
    b = [i * 13 + j * 7 + 5 for i in range(N) for j in range(N)]
    c = [0] * (N * N)
    t0 = mark_now()
    matmul(a, b, c, N)
    total = 0
    for v in c:
        total = total * 31 + v & M64
    report("matmul-u64", t0, total)


def mandelbrot():
    w = 600
    h = 400
    t0 = mark_now()
    total = 0
    for y in range(h):
        ci = (y / h) * 2.0 - 1.0
        for x in range(w):
            cr = (x / w) * 3.0 - 2.0
            zr = 0.0
            zi = 0.0
            it = 0
            while it < 200 and zr * zr + zi * zi <= 4.0:
                t = zr * zr - zi * zi + cr
                zi = 2.0 * zr * zi + ci
                zr = t
                it += 1
            total += it
    report("mandelbrot", t0, total)


def main():
    sel = selected()
    if want(sel, 1):
        mat_f64()
    if want(sel, 2):
        mat_u64()
    if want(sel, 3):
        mandelbrot()


main()
