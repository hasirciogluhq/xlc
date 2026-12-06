// Go twin of strings.xl.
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

const LEN = 8388608
const PLEN = 10

func naive(t []byte, p []byte) uint64 {
	n, m := len(t), len(p)
	var sum uint64
	for i := 0; i < n-m+1; i++ {
		j := 0
		for j < m && t[i+j] == p[j] {
			j++
		}
		if j == m {
			sum += uint64(i) + 1
		}
	}
	return sum
}

func kmp(t []byte, p []byte) uint64 {
	m := len(p)
	fail := make([]int, m)
	k := 0
	for i := 1; i < m; i++ {
		for k > 0 && p[i] != p[k] {
			k = fail[k-1]
		}
		if p[i] == p[k] {
			k++
		}
		fail[i] = k
	}
	var sum uint64
	q := 0
	for i := 0; i < len(t); i++ {
		for q > 0 && t[i] != p[q] {
			q = fail[q-1]
		}
		if t[i] == p[q] {
			q++
		}
		if q == m {
			sum += uint64(i+1-m) + 1
			q = fail[q-1]
		}
	}
	return sum
}

func rabinKarp(t []byte, p []byte) uint64 {
	n, m := len(t), len(p)
	var base uint64 = 257
	var top uint64 = 1
	var hp, ht uint64
	for i := 0; i < m; i++ {
		hp = hp*base + uint64(p[i])
		ht = ht*base + uint64(t[i])
		if i > 0 {
			top = top * base
		}
	}
	var sum uint64
	i := 0
	for {
		if ht == hp {
			j := 0
			for j < m && t[i+j] == p[j] {
				j++
			}
			if j == m {
				sum += uint64(i) + 1
			}
		}
		if i+m >= n {
			break
		}
		ht = (ht-uint64(t[i])*top)*base + uint64(t[i+m])
		i++
	}
	return sum
}

func main() {
	sel := selected()
	r := NewRng(61)
	text := make([]byte, LEN)
	for i := range text {
		text[i] = 'a' + byte(r.Below(4))
	}
	pat := make([]byte, PLEN)
	copy(pat, text[LEN/2:LEN/2+PLEN])

	if sel == 0 || sel == 1 {
		t0 := time.Now()
		report("naive", t0, naive(text, pat))
	}
	if sel == 0 || sel == 2 {
		t0 := time.Now()
		report("kmp", t0, kmp(text, pat))
	}
	if sel == 0 || sel == 3 {
		t0 := time.Now()
		report("rabin-karp", t0, rabinKarp(text, pat))
	}
}
