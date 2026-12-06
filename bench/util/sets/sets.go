// Go twin of sets.xl: map[uint32]struct{}, the set Go's standard library offers.
package main

import (
	"os"
	"strconv"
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

func (r *Rng) below(n uint64) uint64 { return r.next() % n }

const U = 1000000
const INSERTS = 1000000
const ROUNDS = 3
const PASSES = 20
const SETS = 2000
const PER_SET = 64
const FLOW_U = 8192
const FLOW_ROUNDS = 20
const SCRATCH = 200000
const SCRATCH_FILL = 50
const SCRATCH_U = 4096

func main() {
	sel := uint64(0)
	if len(os.Args) > 1 {
		if v, err := strconv.ParseUint(os.Args[1], 10, 64); err == nil {
			sel = v
		}
	}
	want := func(k uint64) bool { return sel == 0 || sel == k }
	if want(1) {
		r := newRng(1)
		t0 := markNow()
		s := map[uint32]struct{}{}
		for i := 0; i < INSERTS; i++ {
			s[uint32(r.below(U))] = struct{}{}
		}
		var hits uint64
		for round := 0; round < ROUNDS; round++ {
			for i := 0; i < INSERTS; i++ {
				if _, ok := s[uint32(r.below(U))]; ok {
					hits++
				}
			}
		}
		reportMark("insert-contains", t0, hits+uint64(len(s)))
	}
	if want(2) {
		r := newRng(2)
		s := map[uint32]struct{}{}
		for i := 0; i < INSERTS/4; i++ {
			s[uint32(r.below(U))] = struct{}{}
		}
		t0 := markNow()
		var sum uint64
		for pass := 0; pass < PASSES; pass++ {
			for i := range s {
				sum += uint64(i) + uint64(pass)
			}
		}
		reportMark("iterate", t0, sum)
	}
	if want(3) {
		r := newRng(3)
		sets := make([]map[uint32]struct{}, SETS)
		for k := range sets {
			s := map[uint32]struct{}{}
			for j := 0; j < PER_SET; j++ {
				s[uint32(r.below(FLOW_U))] = struct{}{}
			}
			sets[k] = s
		}
		t0 := markNow()
		var total uint64
		for round := 0; round < FLOW_ROUNDS; round++ {
			acc := map[uint32]struct{}{}
			for k := 0; k < SETS; k++ {
				if (k+round)%2 == 0 {
					for x := range sets[k] {
						acc[x] = struct{}{}
					}
				}
			}
			total += uint64(len(acc))
		}
		reportMark("union", t0, total)
	}
	if want(4) {
		r := newRng(4)
		s := map[uint32]struct{}{}
		t0 := markNow()
		var sum uint64
		for k := 0; k < SCRATCH; k++ {
			for j := 0; j < SCRATCH_FILL; j++ {
				s[uint32(r.next()&(SCRATCH_U-1))] = struct{}{}
			}
			sum += uint64(len(s))
			clear(s)
		}
		reportMark("scratch", t0, sum)
	}
}
