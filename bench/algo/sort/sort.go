// bench twin of sort.xl.
package main

import (
	"fmt"
	"slices"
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

func (r *Rng) below(n uint64) uint64 {
	return r.next() % n
}

func report(name string, start time.Time, sum uint64) {
	fmt.Printf("case %s %d %d\n", name, time.Since(start).Nanoseconds(), sum)
}

const N = 400000

func fill(n int, seed uint64) []uint64 {
	r := newRng(seed)
	v := make([]uint64, n)
	for i := range v {
		v[i] = r.below(1000000000)
	}
	return v
}

func digest(v []uint64) uint64 {
	var sum uint64
	for i := range v {
		if i > 0 && v[i-1] > v[i] {
			return 0
		}
		sum += v[i] * (uint64(i) + 1)
	}
	return sum
}

func insertion(a []uint64, lo, hi int) {
	for i := lo + 1; i < hi; i++ {
		x := a[i]
		j := i
		for j > lo && a[j-1] > x {
			a[j] = a[j-1]
			j--
		}
		a[j] = x
	}
}

func quick(a []uint64, lo, hi int) {
	if hi-lo < 16 {
		insertion(a, lo, hi)
		return
	}
	mid := lo + (hi-lo)/2
	if a[mid] < a[lo] {
		a[mid], a[lo] = a[lo], a[mid]
	}
	if a[hi-1] < a[lo] {
		a[hi-1], a[lo] = a[lo], a[hi-1]
	}
	if a[hi-1] < a[mid] {
		a[hi-1], a[mid] = a[mid], a[hi-1]
	}
	pivot := a[mid]
	i := lo
	j := hi - 1
	for {
		for a[i] < pivot {
			i++
		}
		for a[j] > pivot {
			j--
		}
		if i >= j {
			break
		}
		a[i], a[j] = a[j], a[i]
		i++
		j--
	}
	quick(a, lo, j+1)
	quick(a, j+1, hi)
}

func merge(a, t []uint64, lo, hi int) {
	if hi-lo < 2 {
		return
	}
	mid := lo + (hi-lo)/2
	merge(a, t, lo, mid)
	merge(a, t, mid, hi)
	i, j, k := lo, mid, lo
	for i < mid && j < hi {
		if a[j] < a[i] {
			t[k] = a[j]
			j++
		} else {
			t[k] = a[i]
			i++
		}
		k++
	}
	for i < mid {
		t[k] = a[i]
		i++
		k++
	}
	for j < hi {
		t[k] = a[j]
		j++
		k++
	}
	copy(a[lo:hi], t[lo:hi])
}

func siftDown(a []uint64, start, end int) {
	root := start
	for root*2+1 < end {
		child := root*2 + 1
		if child+1 < end && a[child] < a[child+1] {
			child++
		}
		if a[root] >= a[child] {
			return
		}
		a[root], a[child] = a[child], a[root]
		root = child
	}
}

func heap(a []uint64) {
	n := len(a)
	i := n / 2
	for i > 0 {
		i--
		siftDown(a, i, n)
	}
	end := n
	for end > 1 {
		end--
		a[0], a[end] = a[end], a[0]
		siftDown(a, 0, end)
	}
}

func main() {
	v := fill(N, 1)
	t0 := time.Now()
	quick(v, 0, len(v))
	report("quicksort", t0, digest(v))

	v = fill(N, 2)
	buf := fill(N, 3)
	t0 = time.Now()
	merge(v, buf, 0, len(v))
	report("mergesort", t0, digest(v))

	v = fill(N, 4)
	t0 = time.Now()
	heap(v)
	report("heapsort", t0, digest(v))

	v = fill(N/40, 5)
	t0 = time.Now()
	insertion(v, 0, len(v))
	report("insertion", t0, digest(v))

	v = fill(N, 6)
	t0 = time.Now()
	slices.Sort(v)
	report("std-sort", t0, digest(v))
}
