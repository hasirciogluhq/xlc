// Go twin of hashmap.xl.
package main

import (
	"fmt"
	"os"
	"strconv"
	"time"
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

func report(name string, start time.Time, sum uint64) {
	fmt.Printf("case %s %d %d\n", name, time.Since(start).Nanoseconds(), sum)
}

const N = 1000000
const LOOKUP_ROUNDS = 3
const ITER_PASSES = 20
const NS = 500000

func keys(n int, seed uint64) []uint64 {
	r := newRng(seed)
	v := make([]uint64, n)
	for i := range v {
		v[i] = r.next()
	}
	return v
}

func filled(k []uint64) map[uint64]uint64 {
	m := map[uint64]uint64{}
	for i := 0; i < len(k); i++ {
		m[k[i]] = uint64(i)
	}
	return m
}

func names(n, step int) []string {
	v := make([]string, n)
	for i := range v {
		v[i] = "key" + strconv.Itoa(i*step%n)
	}
	return v
}

func main() {
	var sel uint64
	if len(os.Args) > 1 {
		sel, _ = strconv.ParseUint(os.Args[1], 10, 64)
	}
	want := func(k uint64) bool { return sel == 0 || sel == k }
	if want(1) {
		k := keys(N, 1)
		t0 := time.Now()
		m := map[uint64]uint64{}
		for i := 0; i < N; i++ {
			m[k[i]] = uint64(i)
		}
		report("insert", t0, uint64(len(m)))
	}
	if want(2) {
		k := keys(N, 2)
		m := filled(k)
		t0 := time.Now()
		var sum uint64
		for round := 0; round < LOOKUP_ROUNDS; round++ {
			for i := 0; i < N; i++ {
				if v, ok := m[k[i]]; ok {
					sum += v + uint64(round)
				}
			}
		}
		report("lookup-hit", t0, sum)
	}
	if want(3) {
		k := keys(N, 3)
		m := filled(k)
		miss := keys(N, 33)
		t0 := time.Now()
		var sum uint64
		for round := 0; round < LOOKUP_ROUNDS; round++ {
			for i := 0; i < N; i++ {
				if v, ok := m[miss[i]+uint64(round)]; ok {
					sum += v
				} else {
					sum++
				}
			}
		}
		report("lookup-miss", t0, sum)
	}
	if want(4) {
		k := keys(N, 4)
		m := filled(k)
		t0 := time.Now()
		var sum uint64
		for i := 0; i < N/2; i++ {
			if v, ok := m[k[i*2]]; ok {
				sum += v
				delete(m, k[i*2])
			}
		}
		report("remove", t0, sum+uint64(len(m)))
	}
	if want(5) {
		k := keys(N, 5)
		m := filled(k)
		t0 := time.Now()
		var sum uint64
		for pass := 0; pass < ITER_PASSES; pass++ {
			for key, v := range m {
				sum += (key ^ v) + uint64(pass)
			}
		}
		report("iterate", t0, sum)
	}
	if want(6) {
		ins := names(NS, 1)
		probes := names(NS, 7919)
		t0 := time.Now()
		m := map[string]uint64{}
		var j uint64
		for len(ins) > 0 {
			s := ins[len(ins)-1]
			ins = ins[:len(ins)-1]
			m[s] = j
			j++
		}
		var sum uint64
		for len(probes) > 0 {
			p := probes[len(probes)-1]
			probes = probes[:len(probes)-1]
			if v, ok := m[p]; ok {
				sum += v + 1
			}
		}
		report("string-keys", t0, sum+uint64(len(m)))
	}
}
