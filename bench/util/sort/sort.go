// Go twin of sort.xl: slices.Sort (pdqsort) for plain keys and slices.SortStableFunc for the
// argsorts, the records and the name entries.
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
const ND = 500000

type Diag struct{ file, line, column, tag uint32 }

func diags(n int, seed uint64) []Diag {
	r := newRng(seed)
	v := make([]Diag, n)
	for i := range v {
		f := uint32(r.next() % 8)
		l := uint32(r.next() % 5000)
		c := uint32(r.next() % 120)
		v[i] = Diag{f, l, c, uint32(i)}
	}
	return v
}

func cmpDiag(a, b Diag) int {
	if c := cmp.Compare(a.file, b.file); c != 0 {
		return c
	}
	if c := cmp.Compare(a.line, b.line); c != 0 {
		return c
	}
	return cmp.Compare(a.column, b.column)
}

type NameEntry struct {
	name string
	idx  uint32
}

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
	// Cases 6 to 8 are one job in Go: the stable sort by the three fields.
	names := []string{"structs-compare", "structs-keys", "structs-key-then"}
	for k := uint64(6); k <= 8; k++ {
		if want(k) {
			v := diags(ND, k)
			t0 := markNow()
			slices.SortStableFunc(v, cmpDiag)
			var s uint64
			for i := range v {
				s += uint64(v[i].tag) * uint64(i+1)
			}
			reportMark(names[k-6], t0, s)
		}
	}
	if want(9) {
		r := newRng(9)
		v := make([]NameEntry, NT)
		for i := range v {
			x := r.next()
			v[i] = NameEntry{"sym_" + strconv.FormatUint(x%97, 10) + "_" + strconv.FormatUint((x>>8)%50000, 10), uint32(i)}
		}
		t0 := markNow()
		slices.SortStableFunc(v, func(a, b NameEntry) int { return strings.Compare(a.name, b.name) })
		var s uint64
		for i := range v {
			s += uint64(v[i].idx) * uint64(i+1)
		}
		reportMark("entries-by-name", t0, s)
	}
}
