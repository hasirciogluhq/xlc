// Go twin of primes.xl.
package main

import (
	"fmt"
	"os"
	"strconv"
	"time"
)

type Rng struct{ s uint64 }

func NewRng(seed uint64) *Rng {
	if seed == 0 {
		seed = 0x9e3779b97f4a7c15
	}
	return &Rng{s: seed}
}

func (r *Rng) Next() uint64 {
	x := r.s
	x ^= x >> 12
	x ^= x << 25
	x ^= x >> 27
	r.s = x
	return x * 0x2545f4914f6cdd1d
}

func (r *Rng) Below(n uint64) uint64 {
	return r.Next() % n
}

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

const LIMIT = 20000000

func sieve() {
	t0 := time.Now()
	s := make([]byte, LIMIT+1)
	for i := range s {
		s[i] = 1
	}
	s[0] = 0
	s[1] = 0
	for i := 2; i*i <= LIMIT; i++ {
		if s[i] != 0 {
			for j := i * i; j <= LIMIT; j += i {
				s[j] = 0
			}
		}
	}
	var count, sum uint64
	for k := 0; k < LIMIT+1; k++ {
		if s[k] != 0 {
			count++
			sum += uint64(k)
		}
	}
	report("sieve", t0, sum*31+count)
}

// powMod is a^e mod m for m < 2^32, so a product fits in 64 bits.
func powMod(a, e, m uint64) uint64 {
	var r uint64 = 1
	b := a % m
	x := e
	for x > 0 {
		if x&1 != 0 {
			r = r * b % m
		}
		b = b * b % m
		x >>= 1
	}
	return r
}

func witness(a, n, d, s uint64) bool {
	x := powMod(a, d, n)
	if x == 1 || x == n-1 {
		return false
	}
	for i := uint64(1); i < s; i++ {
		x = x * x % n
		if x == n-1 {
			return false
		}
	}
	return true
}

func isPrime(n uint64) bool {
	if n < 2 {
		return false
	}
	if n%2 == 0 {
		return n == 2
	}
	d := n - 1
	var s uint64
	for d%2 == 0 {
		d /= 2
		s++
	}
	if n != 2 && n != 7 && n != 61 {
		if witness(2, n, d, s) || witness(7, n, d, s) || witness(61, n, d, s) {
			return false
		}
	}
	return true
}

func millerRabin() {
	t0 := time.Now()
	var count, sum uint64
	var n uint64 = 1000000001
	for i := 0; i < 400000; i++ {
		if isPrime(n) {
			count++
			sum += n
		}
		n += 2
	}
	report("miller-rabin", t0, sum*31+count)
}

func gcd(a, b uint64) uint64 {
	x, y := a, b
	for y != 0 {
		t := x % y
		x = y
		y = t
	}
	return x
}

func gcds() {
	r := NewRng(31)
	t0 := time.Now()
	var sum uint64
	for i := 0; i < 3000000; i++ {
		a := r.Below(1000000000) + 1
		b := r.Below(1000000000) + 1
		sum += gcd(a, b)
	}
	report("gcd", t0, sum)
}

func main() {
	sel := selected()
	if sel == 0 || sel == 1 {
		sieve()
	}
	if sel == 0 || sel == 2 {
		millerRabin()
	}
	if sel == 0 || sel == 3 {
		gcds()
	}
}
