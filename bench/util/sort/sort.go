// Go twin of sort.xl: slices.Sort (pdqsort) for plain keys and slices.SortStableFunc for the
// argsorts.
package main

import (
	"cmp"
	"os"
	"slices"
	"strconv"
	"strings"
)

type Rng struct{ s uint64 }

func newRng(seed uint64) *Rng {
	if seed == 0 {
		seed = 0x9e3779b97f4a7c15
	}
	return &Rng{seed}
}

func (r *Rng) next() uint64 {
	x := r.s
	x ^= x >> 12
	x ^= x << 25
	x ^= x >> 27
	r.s = x
	return x * 0x2545f4914f6cdd1d
}

const N = 1000000
const NT = 200000

func words(n int, seed uint64, m uint64) []uint64 {
	r := newRng(seed)
	v := make([]uint64, n)
	for i := range v {
		x := r.next()
		if m != 0 {
			x %= m
		}
		v[i] = x
	}
	return v
}

func weigh(v []uint64) uint64 {
	var s uint64
	for i := range v {
		s += v[i] * uint64(i+1)
	}
	return s
}

func weighOrder(v []uint32) uint64 {
	var s uint64
	for i := range v {
		s += uint64(v[i]) * uint64(i+1)
	}
	return s
}

func main() {
	sel := uint64(0)
	if len(os.Args) > 1 {
		if v, err := strconv.ParseUint(os.Args[1], 10, 64); err == nil {
			sel = v
		}
	}
	want := func(k uint64) bool { return sel == 0 || sel == k }
	if want(1) {
		v := words(N, 1, 0)
		t0 := markNow()
		slices.Sort(v)
		reportMark("u64-random", t0, weigh(v))
	}
	if want(2) {
		v := words(N, 2, 65536)
		t0 := markNow()
		slices.Sort(v)
		reportMark("u64-small", t0, weigh(v))
	}
	if want(3) {
		w := words(N, 3, 0)
		v := make([]uint32, N)
		for i := range v {
			v[i] = uint32(w[i] >> 32)
		}
		t0 := markNow()
		slices.Sort(v)
		var s uint64
		for i := range v {
			s += uint64(v[i]) * uint64(i+1)
		}
		reportMark("u32-random", t0, s)
	}
	if want(4) {
		k := words(N, 4, 1000)
		t0 := markNow()
		order := make([]uint32, N)
		for i := range order {
			order[i] = uint32(i)
		}
		slices.SortStableFunc(order, func(a, b uint32) int { return cmp.Compare(k[a], k[b]) })
		reportMark("argsort-ties", t0, weighOrder(order))
	}
	if want(5) {
		r := newRng(5)
		owned := make([]string, NT)
		for i := range owned {
			x := r.next()
			owned[i] = "sym_" + strconv.FormatUint(x%97, 10) + "_" + strconv.FormatUint((x>>8)%50000, 10)
		}
		t0 := markNow()
		order := make([]uint32, NT)
		for i := range order {
			order[i] = uint32(i)
		}
		slices.SortStableFunc(order, func(a, b uint32) int { return strings.Compare(owned[a], owned[b]) })
		reportMark("argsort-names", t0, weighOrder(order))
	}
}
