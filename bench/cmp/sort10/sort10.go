// cmp twin of sort10.xl.
package main

import (
	"fmt"
	"os"
	"slices"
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

const N = 1000000
const NS = 10000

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
	for i := 0; i < len(v); i++ {
		if i > 0 && v[i-1] > v[i] {
			return 0
		}
		sum += v[i] * uint64(i+1)
	}
	return sum
}

func bubble(a []uint64) {
	end := len(a)
	for end > 1 {
		swapped := false
		for i := 1; i < end; i++ {
			if a[i-1] > a[i] {
				a[i-1], a[i] = a[i], a[i-1]
				swapped = true
			}
		}
		if !swapped {
			return
		}
		end--
	}
}

func selection(a []uint64) {
	n := len(a)
	for i := 0; i < n; i++ {
		m := i
		for j := i + 1; j < n; j++ {
			if a[j] < a[m] {
				m = j
			}
		}
		a[i], a[m] = a[m], a[i]
	}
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

func shell(a []uint64) {
	n := len(a)
	h := 1
	for h < n/3 {
		h = h*3 + 1
	}
	for h >= 1 {
		for i := h; i < n; i++ {
			x := a[i]
			j := i
			for j >= h && a[j-h] > x {
				a[j] = a[j-h]
				j -= h
			}
			a[j] = x
		}
		h /= 3
	}
}

func comb(a []uint64) {
	n := len(a)
	gap := n
	sorted := false
	for !sorted {
		gap = gap * 10 / 13
		if gap <= 1 {
			gap = 1
			sorted = true
		}
		for i := 0; i < n-gap; i++ {
			if a[i] > a[i+gap] {
				a[i], a[i+gap] = a[i+gap], a[i]
				sorted = false
			}
		}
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

func radix(a, t []uint64) {
	n := len(a)
	cnt := make([]int, 256)
	src, dst := a, t
	for shift := uint(0); shift < 32; shift += 8 {
		for i := range cnt {
			cnt[i] = 0
		}
		for i := 0; i < n; i++ {
			cnt[(src[i]>>shift)&0xff]++
		}
		pos := 0
		for i := 0; i < 256; i++ {
			c := cnt[i]
			cnt[i] = pos
			pos += c
		}
		for i := 0; i < n; i++ {
			d := (src[i] >> shift) & 0xff
			dst[cnt[d]] = src[i]
			cnt[d]++
		}
		src, dst = dst, src
	}
}

func main() {
	var sel uint64
	if len(os.Args) > 1 {
		sel, _ = strconv.ParseUint(os.Args[1], 10, 64)
	}
	want := func(k uint64) bool { return sel == 0 || sel == k }
	if want(1) {
		v := fill(NS, 1)
		t0 := time.Now()
		bubble(v)
		report("bubble", t0, digest(v))
	}
	if want(2) {
		v := fill(NS, 2)
		t0 := time.Now()
		selection(v)
		report("selection", t0, digest(v))
	}
	if want(3) {
		v := fill(NS, 3)
		t0 := time.Now()
		insertion(v, 0, len(v))
		report("insertion", t0, digest(v))
	}
	if want(4) {
		v := fill(N, 4)
		t0 := time.Now()
		shell(v)
		report("shell", t0, digest(v))
	}
	if want(5) {
		v := fill(N, 5)
		t0 := time.Now()
		comb(v)
		report("comb", t0, digest(v))
	}
	if want(6) {
		v := fill(N, 6)
		t0 := time.Now()
		quick(v, 0, len(v))
		report("quick", t0, digest(v))
	}
	if want(7) {
		v := fill(N, 7)
		buf := fill(N, 70)
		t0 := time.Now()
		merge(v, buf, 0, len(v))
		report("merge", t0, digest(v))
	}
	if want(8) {
		v := fill(N, 8)
		t0 := time.Now()
		heap(v)
		report("heap", t0, digest(v))
	}
	if want(9) {
		v := fill(N, 9)
		buf := fill(N, 90)
		t0 := time.Now()
		radix(v, buf)
		report("radix", t0, digest(v))
	}
	if want(10) {
		v := fill(N, 10)
		t0 := time.Now()
		slices.Sort(v)
		report("std-sort", t0, digest(v))
	}
}
