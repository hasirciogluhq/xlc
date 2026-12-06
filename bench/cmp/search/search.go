// Go twin of search.xl.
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

const N = 1048576
const LOOKUPS = 2000000
const TABLE_BITS = 21

func lowerBound(a []uint64, x uint64) int {
	lo := 0
	hi := len(a)
	for lo < hi {
		mid := lo + (hi-lo)/2
		if a[mid] < x {
			lo = mid + 1
		} else {
			hi = mid
		}
	}
	return lo
}

func binarySearch() {
	v := make([]uint64, N)
	for i := range v {
		v[i] = uint64(i) * 3
	}
	r := NewRng(7)
	t0 := time.Now()
	var sum uint64
	for i := 0; i < LOOKUPS; i++ {
		sum += uint64(lowerBound(v, r.Below(N*3)))
	}
	report("binary-search", t0, sum)
}

func slotOf(key uint64) int {
	return int((key * 0x9e3779b97f4a7c15) >> (64 - TABLE_BITS))
}

// openAddressing never stores a zero key: zero marks an empty slot.
func openAddressing() {
	capacity := 1 << TABLE_BITS
	mask := capacity - 1
	k := make([]uint64, capacity)
	w := make([]uint64, capacity)
	t0 := time.Now()
	r := NewRng(11)
	for i := 0; i < N; i++ {
		key := r.Next() | 1
		s := slotOf(key)
		for k[s] != 0 && k[s] != key {
			s = (s + 1) & mask
		}
		k[s] = key
		w[s] = uint64(i)
	}
	var sum, found uint64
	r = NewRng(11)
	miss := NewRng(12)
	for i := 0; i < LOOKUPS; i++ {
		var key uint64
		if i%2 == 0 {
			key = r.Next()
		} else {
			key = miss.Next()
		}
		key |= 1
		s := slotOf(key)
		for k[s] != 0 {
			if k[s] == key {
				sum += w[s]
				found++
				break
			}
			s = (s + 1) & mask
		}
	}
	report("open-addressing", t0, sum*31+found)
}

func main() {
	sel := selected()
	if sel == 0 || sel == 1 {
		binarySearch()
	}
	if sel == 0 || sel == 2 {
		openAddressing()
	}
}
