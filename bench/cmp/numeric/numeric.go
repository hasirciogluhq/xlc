// Go twin of numeric.xl. The Go compiler may fuse x*y+z into one FMA instruction on arm64,
// which rounds once instead of twice; an explicit float64() conversion forbids that, so the
// float results match the xlang and Rust builds bit for bit.
package main

import (
	"fmt"
	"os"
	"strconv"
	"time"
)

func report(name string, start time.Time, sum uint64) {
	fmt.Printf("case %s %d %d\n", name, time.Since(start).Nanoseconds(), sum)
}

func selected() uint64 {
	if len(os.Args) < 2 {
		return 0
	}
	v, err := strconv.ParseUint(os.Args[1], 10, 64)
	if err != nil {
		return 0
	}
	return v
}

const N = 256

func matF64() {
	a := make([]float64, 0, N*N)
	b := make([]float64, 0, N*N)
	for i := 0; i < N; i++ {
		for j := 0; j < N; j++ {
			a = append(a, float64((i*j)%7)*0.25)
			b = append(b, float64((i+2*j)%5)*0.5)
		}
	}
	c := make([]float64, N*N)
	t0 := time.Now()
	for i := 0; i < N; i++ {
		for k := 0; k < N; k++ {
			x := a[i*N+k]
			for j := 0; j < N; j++ {
				c[i*N+j] = c[i*N+j] + float64(x*b[k*N+j])
			}
		}
	}
	var sum float64
	for _, v := range c {
		sum = sum + v
	}
	report("matmul-f64", t0, uint64(int64(sum*4.0)))
}

func matU64() {
	a := make([]uint64, 0, N*N)
	b := make([]uint64, 0, N*N)
	for i := 0; i < N; i++ {
		for j := 0; j < N; j++ {
			a = append(a, uint64(i*31+j*17))
			b = append(b, uint64(i*13+j*7+5))
		}
	}
	c := make([]uint64, N*N)
	t0 := time.Now()
	for i := 0; i < N; i++ {
		for k := 0; k < N; k++ {
			x := a[i*N+k]
			for j := 0; j < N; j++ {
				c[i*N+j] = c[i*N+j] + x*b[k*N+j]
			}
		}
	}
	var sum uint64
	for _, v := range c {
		sum = sum*31 + v
	}
	report("matmul-u64", t0, sum)
}

func mandelbrot() {
	w, h := 600, 400
	t0 := time.Now()
	var total uint64
	for y := 0; y < h; y++ {
		ci := float64(float64(y)/float64(h)*2.0) - 1.0
		for x := 0; x < w; x++ {
			cr := float64(float64(x)/float64(w)*3.0) - 2.0
			var zr, zi float64
			var it uint64
			for it < 200 && float64(zr*zr)+float64(zi*zi) <= 4.0 {
				t := float64(zr*zr) - float64(zi*zi) + cr
				zi = float64(2.0*zr*zi) + ci
				zr = t
				it++
			}
			total += it
		}
	}
	report("mandelbrot", t0, total)
}

func main() {
	sel := selected()
	if sel == 0 || sel == 1 {
		matF64()
	}
	if sel == 0 || sel == 2 {
		matU64()
	}
	if sel == 0 || sel == 3 {
		mandelbrot()
	}
}
