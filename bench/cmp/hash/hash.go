// cmp twin of hash.xl.
package main

import (
	"fmt"
	"math/bits"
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

const LEN = 16777216
const WORDS = 4194304
const ROUNDS = 2

func bytesOf(n int) []byte {
	r := newRng(21)
	v := make([]byte, n)
	for i := range v {
		v[i] = byte(r.next() >> 56)
	}
	return v
}

func wordsOf(n int) []uint64 {
	r := newRng(22)
	v := make([]uint64, n)
	for i := range v {
		v[i] = r.next()
	}
	return v
}

func fnv1a(p []byte) uint64 {
	h := uint64(0xcbf29ce484222325)
	for _, b := range p {
		h = (h ^ uint64(b)) * 0x100000001b3
	}
	return h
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

func crc32(t []uint32, p []byte) uint32 {
	c := uint32(0xffffffff)
	for _, b := range p {
		c = t[(c^uint32(b))&0xff] ^ (c >> 8)
	}
	return c ^ 0xffffffff
}

func adler32(p []byte) uint32 {
	a, b := uint32(1), uint32(0)
	for _, x := range p {
		a = (a + uint32(x)) % 65521
		b = (b + a) % 65521
	}
	return (b << 16) | a
}

func djb2(p []byte) uint64 {
	h := uint64(5381)
	for _, b := range p {
		h = h*33 + uint64(b)
	}
	return h
}

const P1 uint64 = 0x9e3779b185ebca87
const P2 uint64 = 0xc2b2ae3d27d4eb4f

func lane(acc, w uint64) uint64 {
	return bits.RotateLeft64(acc+w*P2, 31) * P1
}

func xxWords(p []uint64) uint64 {
	// Variables, not constants: Go refuses constant expressions that wrap.
	p1, p2 := P1, P2
	a := p1 + p2
	b := p2
	c := uint64(0)
	d := -p1
	for i := 0; i < len(p); i += 4 {
		a = lane(a, p[i])
		b = lane(b, p[i+1])
		c = lane(c, p[i+2])
		d = lane(d, p[i+3])
	}
	return bits.RotateLeft64(a, 1) + bits.RotateLeft64(b, 7) + bits.RotateLeft64(c, 12) + bits.RotateLeft64(d, 18)
}

func mix(x uint64) uint64 {
	z := x + 0x9e3779b97f4a7c15
	z = (z ^ (z >> 30)) * 0xbf58476d1ce4e5b9
	z = (z ^ (z >> 27)) * 0x94d049bb133111eb
	return z ^ (z >> 31)
}

func main() {
	var sel uint64
	if len(os.Args) > 1 {
		sel, _ = strconv.ParseUint(os.Args[1], 10, 64)
	}
	want := func(k uint64) bool { return sel == 0 || sel == k }
	if want(1) {
		buf := bytesOf(LEN)
		t0 := time.Now()
		var sum uint64
		for r := 0; r < ROUNDS; r++ {
			sum ^= fnv1a(buf[:LEN-r])
		}
		report("fnv1a", t0, sum)
	}
	if want(2) {
		buf := bytesOf(LEN)
		table := crcTable()
		t0 := time.Now()
		var sum uint64
		for r := 0; r < ROUNDS; r++ {
			sum = sum*31 + uint64(crc32(table, buf[:LEN-r]))
		}
		report("crc32", t0, sum)
	}
	if want(3) {
		buf := bytesOf(LEN)
		t0 := time.Now()
		var sum uint64
		for r := 0; r < ROUNDS; r++ {
			sum = sum*31 + uint64(adler32(buf[:LEN-r]))
		}
		report("adler32", t0, sum)
	}
	if want(4) {
		buf := bytesOf(LEN)
		t0 := time.Now()
		var sum uint64
		for r := 0; r < ROUNDS; r++ {
			sum ^= djb2(buf[:LEN-r])
		}
		report("djb2", t0, sum)
	}
	if want(5) {
		w := wordsOf(WORDS)
		t0 := time.Now()
		var sum uint64
		for r := 0; r < ROUNDS*4; r++ {
			sum = sum*31 + xxWords(w[:WORDS-r*4])
		}
		report("xxh64-words", t0, sum)
	}
	if want(6) {
		t0 := time.Now()
		var sum uint64
		for i := uint64(0); i < LEN*ROUNDS; i++ {
			sum += mix(i)
		}
		report("splitmix64", t0, sum)
	}
}
