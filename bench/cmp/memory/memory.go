// cmp twin of memory.xl.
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

func (r *Rng) below(n uint64) uint64 { return r.next() % n }

func report(name string, start time.Time, sum uint64) {
	fmt.Printf("case %s %d %d\n", name, time.Since(start).Nanoseconds(), sum)
}

const WORDS = 8388608
const BYTES = 67108864
const COPY_ROUNDS = 20
const FILL_ROUNDS = 20
const MOVE_ROUNDS = 20
const NODES = 1000000
const NODE_ROUNDS = 4
const CHASE_N = 16777216
const CHASE_STEPS = 4000000
const SIDE = 4096
const ROW_ROUNDS = 16
const COL_ROUNDS = 1

type Node struct{ a, b, c, d uint64 }

func pattern(i int) uint64 {
	return uint64(i) * 0x9e3779b97f4a7c15
}

func bytes(n int) []byte {
	p := make([]byte, n)
	for i := 0; i < n; i++ {
		p[i] = byte(pattern(i) >> 56)
	}
	return p
}

func sampleBytes(p []byte) uint64 {
	var sum uint64
	for i := 0; i < len(p); i += 4099 {
		sum = sum*31 + uint64(p[i])
	}
	return sum
}

// The same sample over the little-endian bytes of p.
func sampleWords(p []uint64) uint64 {
	var sum uint64
	for i := 0; i < len(p)*8; i += 4099 {
		b := byte(p[i/8] >> (8 * uint(i%8)))
		sum = sum*31 + uint64(b)
	}
	return sum
}

func copyCase() {
	src := make([]uint64, WORDS)
	dst := make([]uint64, WORDS)
	for i := 0; i < WORDS; i++ {
		src[i] = pattern(i)
		dst[i] = uint64(i)
	}
	t0 := time.Now()
	var sum uint64
	for r := 0; r < COPY_ROUNDS; r++ {
		src[r] += uint64(r)
		copy(dst, src)
		sum += dst[(r*1000003)%WORDS]
	}
	sum += sampleWords(dst)
	report("memcpy", t0, sum)
}

func fillCase() {
	buf := bytes(BYTES)
	t0 := time.Now()
	var sum uint64
	for r := 0; r < FILL_ROUNDS; r++ {
		v := byte(r*37 + 1)
		for i := range buf {
			buf[i] = v
		}
		sum += sampleBytes(buf)
	}
	report("memset", t0, sum)
}

func moveCase() {
	buf := bytes(BYTES)
	t0 := time.Now()
	var sum uint64
	for r := 0; r < MOVE_ROUNDS; r++ {
		off := 1 + r%7
		if r%2 == 0 {
			copy(buf[0:], buf[off:])
		} else {
			copy(buf[off:], buf[:BYTES-off])
		}
		sum += uint64(buf[(r*1000003)%BYTES])
	}
	sum += sampleBytes(buf)
	report("memmove", t0, sum)
}

func allocCase() {
	ptrs := make([]*Node, NODES)
	t0 := time.Now()
	var sum uint64
	for round := 0; round < NODE_ROUNDS; round++ {
		r := uint64(round)
		for i := 0; i < NODES; i++ {
			x := uint64(i)
			ptrs[i] = &Node{a: x, b: x * 3, c: r, d: x ^ r}
		}
		for _, p := range ptrs {
			sum += p.a + p.b*p.c + p.d
		}
		for i := range ptrs {
			ptrs[i] = nil
		}
	}
	report("alloc-small", t0, sum)
}

func chaseCase() {
	next := make([]uint32, CHASE_N)
	for i := range next {
		next[i] = uint32(i)
	}
	r := newRng(5)
	for i := CHASE_N - 1; i > 0; i-- {
		j := int(r.below(uint64(i)))
		next[i], next[j] = next[j], next[i]
	}
	t0 := time.Now()
	k := 0
	var sum uint64
	for s := 0; s < CHASE_STEPS; s++ {
		k = int(next[k])
		sum += uint64(k)
	}
	report("pointer-chase", t0, sum)
}

func matrix() []uint32 {
	n := SIDE * SIDE
	m := make([]uint32, n)
	for i := 0; i < n; i++ {
		m[i] = uint32(uint64(i) * 2654435761)
	}
	return m
}

func rowCase() {
	m := matrix()
	t0 := time.Now()
	var sum uint64
	for round := 0; round < ROW_ROUNDS; round++ {
		for r := 0; r < SIDE; r++ {
			var s uint64
			for c := 0; c < SIDE; c++ {
				s += uint64(m[r*SIDE+c])
			}
			sum = sum*31 + s
		}
	}
	report("sum-rows", t0, sum)
}

func colCase() {
	m := matrix()
	t0 := time.Now()
	var sum uint64
	for round := 0; round < COL_ROUNDS; round++ {
		for c := 0; c < SIDE; c++ {
			var s uint64
			for r := 0; r < SIDE; r++ {
				s += uint64(m[r*SIDE+c])
			}
			sum = sum*31 + s
		}
	}
	report("sum-cols", t0, sum)
}

func main() {
	var sel uint64
	if len(os.Args) > 1 {
		sel, _ = strconv.ParseUint(os.Args[1], 10, 64)
	}
	want := func(k uint64) bool { return sel == 0 || sel == k }
	if want(1) {
		copyCase()
	}
	if want(2) {
		fillCase()
	}
	if want(3) {
		moveCase()
	}
	if want(4) {
		allocCase()
	}
	if want(5) {
		chaseCase()
	}
	if want(6) {
		rowCase()
	}
	if want(7) {
		colCase()
	}
}
