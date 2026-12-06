// bench twin of hash.xl.
package main

import (
	"fmt"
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

const LEN = 4194304
const ROUNDS = 4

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

func mix(x uint64) uint64 {
	z := x + 0x9e3779b97f4a7c15
	z = (z ^ (z >> 30)) * 0xbf58476d1ce4e5b9
	z = (z ^ (z >> 27)) * 0x94d049bb133111eb
	return z ^ (z >> 31)
}

func main() {
	r := newRng(21)
	buf := make([]byte, LEN)
	for i := range buf {
		buf[i] = byte(r.next() >> 56)
	}

	t0 := time.Now()
	var sum uint64
	for k := 0; k < ROUNDS; k++ {
		sum ^= fnv1a(buf[:LEN-k])
	}
	report("fnv1a", t0, sum)

	table := crcTable()
	t0 = time.Now()
	sum = 0
	for k := 0; k < ROUNDS; k++ {
		sum = sum*31 + uint64(crc32(table, buf[:LEN-k]))
	}
	report("crc32", t0, sum)

	t0 = time.Now()
	sum = 0
	for k := 0; k < ROUNDS; k++ {
		sum = sum*31 + uint64(adler32(buf[:LEN-k]))
	}
	report("adler32", t0, sum)

	t0 = time.Now()
	sum = 0
	for i := uint64(0); i < LEN*ROUNDS; i++ {
		sum += mix(i)
	}
	report("splitmix", t0, sum)
}
