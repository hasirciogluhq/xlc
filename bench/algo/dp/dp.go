// Go twin of dp.xl.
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

func dna(n int, seed uint64) []uint8 {
	r := NewRng(seed)
	v := make([]uint8, n)
	for i := range v {
		v[i] = uint8(r.Below(4))
	}
	return v
}

func lcs() {
	n := 5000
	a := dna(n, 51)
	b := dna(n, 52)
	row := make([]uint32, n+1)
	t0 := time.Now()
	for i := 1; i < n+1; i++ {
		var diag uint32
		for j := 1; j < n+1; j++ {
			up := row[j]
			if a[i-1] == b[j-1] {
				row[j] = diag + 1
			} else if row[j-1] > up {
				row[j] = row[j-1]
			}
			diag = up
		}
	}
	report("lcs", t0, uint64(row[n]))
}

func levenshtein() {
	n := 4000
	a := dna(n, 53)
	b := dna(n, 54)
	row := make([]uint32, n+1)
	for j := range row {
		row[j] = uint32(j)
	}
	t0 := time.Now()
	for i := 1; i < n+1; i++ {
		diag := row[0]
		row[0] = uint32(i)
		for j := 1; j < n+1; j++ {
			up := row[j]
			var cost uint32 = 1
			if a[i-1] == b[j-1] {
				cost = 0
			}
			best := diag + cost
			if up+1 < best {
				best = up + 1
			}
			if row[j-1]+1 < best {
				best = row[j-1] + 1
			}
			row[j] = best
			diag = up
		}
	}
	report("levenshtein", t0, uint64(row[n]))
}

func knapsack() {
	items := 1000
	capacity := 20000
	r := NewRng(55)
	w := make([]uint32, items)
	val := make([]uint32, items)
	for i := 0; i < items; i++ {
		w[i] = uint32(r.Below(200) + 1)
		val[i] = uint32(r.Below(1000) + 1)
	}
	dp := make([]uint64, capacity+1)
	t0 := time.Now()
	for i := 0; i < items; i++ {
		wi := int(w[i])
		vi := uint64(val[i])
		for c := capacity; c >= wi; c-- {
			take := dp[c-wi] + vi
			if take > dp[c] {
				dp[c] = take
			}
		}
	}
	report("knapsack", t0, dp[capacity])
}

func main() {
	sel := selected()
	if sel == 0 || sel == 1 {
		lcs()
	}
	if sel == 0 || sel == 2 {
		levenshtein()
	}
	if sel == 0 || sel == 3 {
		knapsack()
	}
}
