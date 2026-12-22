// The Go twin of mini.xl: the same work, written the plain way, with the same checksums.
package main

import (
	"fmt"
	"os"
	"strconv"
	"time"
)

type rng struct{ s uint64 }

func (r *rng) next() uint64 {
	r.s ^= r.s >> 12
	r.s ^= r.s << 25
	r.s ^= r.s >> 27
	return r.s * 0x2545F4914F6CDD1D
}

//go:noinline
func fib(n uint64) uint64 {
	if n < 2 {
		return n
	}
	return fib(n-1) + fib(n-2)
}

//go:noinline
func sieve(n int) uint64 {
	v := make([]uint8, 0, n)
	for i := 0; i < n; i++ {
		v = append(v, 1)
	}
	var c uint64
	for i := 2; i < n; i++ {
		if v[i] == 0 {
			continue
		}
		c++
		for j := i * i; j < n; j += i {
			v[j] = 0
		}
	}
	return c
}

//go:noinline
func quick(a []uint64, lo, hi int64) {
	if lo >= hi {
		return
	}
	p, i, j := a[(lo+hi)/2], lo, hi
	for i <= j {
		for a[i] < p {
			i++
		}
		for a[j] > p {
			j--
		}
		if i <= j {
			a[i], a[j] = a[j], a[i]
			i++
			j--
		}
	}
	quick(a, lo, j)
	quick(a, i, hi)
}

//go:noinline
func insertion(a []uint64) {
	for i := 1; i < len(a); i++ {
		x, j := a[i], i
		for j > 0 && a[j-1] > x {
			a[j] = a[j-1]
			j--
		}
		a[j] = x
	}
}

//go:noinline
func matmul(a, b, c []float64, n int) {
	for i := 0; i < n; i++ {
		for j := 0; j < n; j++ {
			s := 0.0
			for k := 0; k < n; k++ {
				s += float64(a[i*n+k] * b[k*n+j])
			}
			c[i*n+j] = s
		}
	}
}

//go:noinline
func collatz(n uint64) uint64 {
	var best uint64
	for i := uint64(1); i < n; i++ {
		x, s := i, uint64(0)
		for x != 1 {
			if x%2 == 0 {
				x /= 2
			} else {
				x = x*3 + 1
			}
			s++
		}
		if s > best {
			best = s
		}
	}
	return best
}

//go:noinline
func widths(n uint64) uint64 {
	var a uint8 = 1
	var d uint32 = 9
	var sum uint64
	for i := uint64(1); i < n; i++ {
		a = a*5 + uint8(i)
		b := int16(int32(i)%4001 - 2000)
		c := int32(b) * 3 / 7
		d ^= uint32(i) << (i % 13)
		sum += uint64(a) + uint64(c+5000) + uint64(d)%(i%97+1) + i/1000
	}
	return sum
}

func filled(n int) []uint64 {
	r := rng{7}
	v := []uint64{}
	for i := 0; i < n; i++ {
		v = append(v, r.next())
	}
	return v
}

func digest(v []uint64) uint64 {
	h := uint64(14695981039346656037)
	for _, x := range v {
		h = (h ^ x) * 1099511628211
	}
	return h
}

func report(name string, t time.Time, sum uint64) {
	fmt.Println("case", name, time.Since(t).Nanoseconds(), sum)
}

func main() {
	only := 0
	if len(os.Args) > 1 {
		only, _ = strconv.Atoi(os.Args[1])
	}
	on := func(k int) bool { return only == 0 || only == k }
	if on(1) {
		t := time.Now()
		r := fib(30)
		report("fib", t, r)
	}
	if on(2) {
		t := time.Now()
		r := sieve(2000000)
		report("sieve", t, r)
	}
	if on(3) {
		v := filled(150000)
		t := time.Now()
		quick(v, 0, 149999)
		report("quicksort", t, digest(v))
	}
	if on(4) {
		v := filled(5000)
		t := time.Now()
		insertion(v)
		report("insertion", t, digest(v))
	}
	if on(5) {
		n := 150
		a, b, c := []float64{}, []float64{}, []float64{}
		for i := 0; i < n*n; i++ {
			a = append(a, float64(i%1000))
			b = append(b, float64(i%7))
			c = append(c, 0)
		}
		t := time.Now()
		matmul(a, b, c, n)
		report("matmul", t, uint64(c[500]))
	}
	if on(6) {
		t := time.Now()
		r := collatz(60000)
		report("collatz", t, r)
	}
	if on(7) {
		t := time.Now()
		r := widths(2000000)
		report("widths", t, r)
	}
	if on(8) {
		t := time.Now()
		m := map[uint64]uint64{}
		for i := uint64(0); i < 60000; i++ {
			m[i*7919] = i
		}
		var sum uint64
		for i := uint64(0); i < 120000; i++ {
			if g, ok := m[i*7919]; ok {
				sum += g
			}
		}
		report("hashmap", t, sum)
	}
	if on(9) {
		t := time.Now()
		w := []uint64{}
		for i := uint64(0); i < 1000000; i++ {
			w = append(w, i*3)
		}
		q := append([]uint64(nil), w...)
		report("vec", t, digest(q))
	}
	if on(10) {
		t := time.Now()
		s := []byte{}
		for i := 0; i < 500000; i++ {
			s = append(s, "ab"...)
		}
		report("string", t, uint64(len(s)))
	}
}
