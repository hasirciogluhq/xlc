// Go twin of vec.xl.
package main

import (
	"fmt"
	"os"
	"slices"
	"strconv"
	"strings"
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

const BIG = 20000000
const MID = 10000000
const SUM_PASSES = 5
const REVERSE_PASSES = 11
const CLONE_PASSES = 10
const STRUCTS = 5000000
const FRONT = 30000
const PIECES = 20000000
const POPS = 40000000

type Item struct {
	a uint64
	b uint32
	c uint32
}

func filled(n int, seed uint64) []uint64 {
	r := newRng(seed)
	v := make([]uint64, 0, n)
	for i := 0; i < n; i++ {
		v = append(v, r.next())
	}
	return v
}

func digest(v []uint64) uint64 {
	sum := uint64(len(v))
	for i := 0; i < len(v); i += 997 {
		sum += v[i] * uint64(i+1)
	}
	return sum
}

func main() {
	var sel uint64
	if len(os.Args) > 1 {
		sel, _ = strconv.ParseUint(os.Args[1], 10, 64)
	}
	want := func(k uint64) bool { return sel == 0 || sel == k }
	if want(1) {
		t0 := time.Now()
		var v []uint64
		for i := 0; i < BIG; i++ {
			v = append(v, uint64(i)*3)
		}
		report("push-grow", t0, digest(v))
	}
	if want(2) {
		t0 := time.Now()
		v := make([]uint64, 0, BIG)
		for i := 0; i < BIG; i++ {
			v = append(v, uint64(i)*3)
		}
		report("push-reserved", t0, digest(v))
	}
	if want(3) {
		v := filled(BIG, 3)
		t0 := time.Now()
		var sum uint64
		for pass := 0; pass < SUM_PASSES; pass++ {
			for i := 0; i < len(v); i++ {
				sum += v[i] ^ uint64(pass)
			}
		}
		report("index-sum", t0, sum)
	}
	if want(4) {
		v := filled(POPS, 4)
		t0 := time.Now()
		var sum uint64
		for len(v) > 0 {
			sum += v[len(v)-1]
			v = v[:len(v)-1]
		}
		report("pop-all", t0, sum)
	}
	if want(5) {
		v := filled(MID, 5)
		t0 := time.Now()
		for pass := 0; pass < REVERSE_PASSES; pass++ {
			slices.Reverse(v)
		}
		report("reverse", t0, digest(v))
	}
	if want(6) {
		v := filled(MID, 6)
		t0 := time.Now()
		var sum uint64
		for pass := 0; pass < CLONE_PASSES; pass++ {
			c := slices.Clone(v)
			sum += c[pass*1000] + c[len(c)-1-pass]
		}
		report("clone", t0, sum)
	}
	if want(7) {
		t0 := time.Now()
		var v []Item
		for i := 0; i < STRUCTS; i++ {
			x := uint64(i)
			v = append(v, Item{a: x * 7, b: uint32(x) ^ 0x5555, c: uint32(x >> 3)})
		}
		var sum uint64
		for i := 0; i < len(v); i++ {
			it := &v[i]
			sum += it.a + uint64(it.b)*3 + uint64(it.c)
		}
		report("struct-vec", t0, sum)
	}
	if want(8) {
		t0 := time.Now()
		var v []uint64
		for i := 0; i < FRONT; i++ {
			v = slices.Insert(v, 0, uint64(i)*5+1)
		}
		report("insert-front", t0, digest(v))
	}
	if want(9) {
		t0 := time.Now()
		var s strings.Builder
		for i := 0; i < PIECES; i++ {
			switch i % 4 {
			case 0:
				s.WriteString("ab")
			case 1:
				s.WriteString("xyz")
			case 2:
				s.WriteString("hello")
			default:
				s.WriteByte('x')
			}
		}
		text := s.String()
		var count uint64
		for i := 0; i < len(text); i++ {
			if text[i] == 'x' {
				count++
			}
		}
		report("string-build", t0, count*1000003+uint64(len(text)))
	}
}
