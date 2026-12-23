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

const grid = 400

// Values 0 to n - 1, n at most 256.
func letters(count int, n uint64) []byte {
	r := rng{11}
	v := make([]byte, count)
	for i := range v {
		v[i] = byte((r.next() >> 40) % n)
	}
	return v
}

//go:noinline
func occurrences(s, p []byte) uint64 {
	var count uint64
	for i := 0; i < len(s)-len(p)+1; i++ {
		j := 0
		for j < len(p) && s[i+j] == p[j] {
			j++
		}
		if j == len(p) {
			count += uint64(i)
		}
	}
	return count
}

func crcTable() []uint32 {
	t := make([]uint32, 256)
	for i := range t {
		c := uint32(i)
		for k := 0; k < 8; k++ {
			if c&1 != 0 {
				c = 0xedb88320 ^ (c >> 1)
			} else {
				c >>= 1
			}
		}
		t[i] = c
	}
	return t
}

//go:noinline
func crc32(t []uint32, p []byte) uint32 {
	c := uint32(0xffffffff)
	for _, b := range p {
		c = t[(c^uint32(b))&0xff] ^ (c >> 8)
	}
	return c ^ 0xffffffff
}

//go:noinline
func lcs(a, b []byte, row []uint32) uint64 {
	for i := range a {
		var diagonal uint32
		for j := range b {
			up := row[j+1]
			if a[i] == b[j] {
				row[j+1] = diagonal + 1
			} else if row[j] > up {
				row[j+1] = row[j]
			}
			diagonal = up
		}
	}
	return uint64(row[len(b)])
}

// Steps from the corner over the cells whose wall is not 0; the sum of the distances.
//
//go:noinline
func bfs(wall []byte, dist, queue []uint32) uint64 {
	head, tail := 0, 1
	var sum uint64
	queue[0] = 0
	dist[0] = 1
	for head < tail {
		at := int(queue[head])
		head++
		d := dist[at]
		sum += uint64(d)
		x, y := at%grid, at/grid
		for k := 0; k < 4; k++ {
			to := at
			if k == 0 && x > 0 {
				to = at - 1
			}
			if k == 1 && x+1 < grid {
				to = at + 1
			}
			if k == 2 && y > 0 {
				to = at - grid
			}
			if k == 3 && y+1 < grid {
				to = at + grid
			}
			if dist[to] == 0 && wall[to] != 0 {
				dist[to] = d + 1
				queue[tail] = uint32(to)
				tail++
			}
		}
	}
	return sum
}

//go:noinline
func lookups(v []uint64, probes uint64) uint64 {
	var sum uint64
	for i := uint64(0); i < probes; i++ {
		key := i * 7919 % 300000
		lo, hi := 0, len(v)
		for lo < hi {
			mid := (lo + hi) / 2
			if v[mid] < key {
				lo = mid + 1
			} else {
				hi = mid
			}
		}
		sum += uint64(lo)
	}
	return sum
}

// One cycle through all of 0 to n - 1, in random order.
func ring(n int) []uint32 {
	r := rng{13}
	v := make([]uint32, n)
	for i := range v {
		v[i] = uint32(i)
	}
	for i := n - 1; i > 0; i-- {
		j := int(r.next()>>20) % i
		v[i], v[j] = v[j], v[i]
	}
	return v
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
		report("calls/fib", t, r)
	}
	if on(2) {
		t := time.Now()
		r := sieve(2000000)
		report("primes/sieve", t, r)
	}
	if on(3) {
		v := filled(150000)
		t := time.Now()
		quick(v, 0, 149999)
		report("sort/quick", t, digest(v))
	}
	if on(4) {
		v := filled(5000)
		t := time.Now()
		insertion(v)
		report("sort/insertion", t, digest(v))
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
		report("numeric/matmul", t, uint64(c[500]))
	}
	if on(6) {
		t := time.Now()
		r := collatz(60000)
		report("loops/collatz", t, r)
	}
	if on(7) {
		t := time.Now()
		r := widths(2000000)
		report("ints/widths", t, r)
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
		report("hashmap/put-get", t, sum)
	}
	if on(9) {
		t := time.Now()
		w := []uint64{}
		for i := uint64(0); i < 1000000; i++ {
			w = append(w, i*3)
		}
		q := append([]uint64(nil), w...)
		report("vec/push-clone", t, digest(q))
	}
	if on(10) {
		t := time.Now()
		s := []byte{}
		for i := 0; i < 500000; i++ {
			s = append(s, "ab"...)
		}
		report("strings/append", t, uint64(len(s)))
	}
	if on(11) {
		v, p := letters(1000000, 4), letters(6, 4)
		t := time.Now()
		r := occurrences(v, p)
		report("strings/search", t, r)
	}
	if on(12) {
		v, tab := letters(1000000, 256), crcTable()
		t := time.Now()
		r := crc32(tab, v)
		report("hash/crc32", t, uint64(r))
	}
	if on(13) {
		v, row := letters(3000, 4), make([]uint32, 1501)
		t := time.Now()
		r := lcs(v[:1500], v[1500:], row)
		report("dp/lcs", t, r)
	}
	if on(14) {
		wall, dist, queue := letters(grid*grid, 8), make([]uint32, grid*grid), make([]uint32, grid*grid)
		t := time.Now()
		r := bfs(wall, dist, queue)
		report("graph/bfs", t, r)
	}
	if on(15) {
		v := make([]uint64, 100000)
		for i := range v {
			v[i] = uint64(i) * 3
		}
		t := time.Now()
		r := lookups(v, 150000)
		report("search/binary", t, r)
	}
	if on(16) {
		v := ring(65536)
		t := time.Now()
		var at uint32
		var sum uint64
		for i := 0; i < 1000000; i++ {
			at = v[at]
			sum += uint64(at)
		}
		report("memory/chase", t, sum)
	}
}
