// Go twin of textmap.xl: Go's map[string]uint64 (a Swiss table since Go 1.24).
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

const NS = 500000
const ROUNDS = 3
const DISTINCT = 50000
const STREAM = 2000000

func names(n, step int, prefix string) []string {
	v := make([]string, n)
	for i := range v {
		v[i] = prefix + strconv.Itoa(i*step%n)
	}
	return v
}

func filled(ns []string) map[string]uint64 {
	m := map[string]uint64{}
	for i := range ns {
		m[ns[i]] = uint64(i)
	}
	return m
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
		ns := names(NS, 1, "key")
		t0 := markNow()
		m := map[string]uint64{}
		for i := 0; i < NS; i++ {
			m[ns[i]] = uint64(i)
		}
		reportMark("insert", t0, uint64(len(m)))
	}
	if want(2) {
		ns := names(NS, 1, "key")
		m := filled(ns)
		probes := names(NS, 7919, "key")
		t0 := markNow()
		var sum uint64
		for round := 0; round < ROUNDS; round++ {
			for i := 0; i < NS; i++ {
				if v, ok := m[probes[i]]; ok {
					sum += v + 1
				}
			}
		}
		reportMark("lookup-hit", t0, sum)
	}
	if want(3) {
		ns := names(NS, 1, "key")
		m := filled(ns)
		probes := names(NS, 7919, "kez")
		t0 := markNow()
		var sum uint64
		for round := 0; round < ROUNDS; round++ {
			for i := 0; i < NS; i++ {
				if _, ok := m[probes[i]]; !ok {
					sum++
				}
			}
		}
		reportMark("lookup-miss", t0, sum)
	}
	if want(4) {
		ns := names(DISTINCT, 1, "ident_")
		r := newRng(4)
		stream := make([]uint32, STREAM)
		for i := range stream {
			stream[i] = uint32(r.below(DISTINCT))
		}
		t0 := markNow()
		m := map[string]uint64{}
		var sum uint64
		for i := 0; i < STREAM; i++ {
			s := ns[stream[i]]
			id, ok := m[s]
			if !ok {
				id = uint64(len(m))
				m[s] = id
			}
			sum += id
		}
		reportMark("intern", t0, sum+uint64(len(m)))
	}
}
