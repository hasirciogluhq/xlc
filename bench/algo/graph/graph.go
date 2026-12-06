// Go twin of graph.xl.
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

const SIDE = 1500
const NODES = 200000
const EDGES = 1000000

func bfsGrid() {
	n := SIDE * SIDE
	r := NewRng(41)
	walls := make([]uint8, n)
	for i := range walls {
		if r.Below(100) < 20 {
			walls[i] = 1
		} else {
			walls[i] = 0
		}
	}
	walls[0] = 0
	walls[1] = 0
	walls[SIDE] = 0
	dist := make([]int32, n)
	for i := range dist {
		dist[i] = -1
	}
	queue := make([]uint32, n)
	t0 := time.Now()
	head := 0
	tail := 1
	queue[0] = 0
	dist[0] = 0
	for head < tail {
		c := int(queue[head])
		head++
		x := c % SIDE
		d := dist[c] + 1
		if x > 0 && walls[c-1] == 0 && dist[c-1] < 0 {
			dist[c-1] = d
			queue[tail] = uint32(c - 1)
			tail++
		}
		if x+1 < SIDE && walls[c+1] == 0 && dist[c+1] < 0 {
			dist[c+1] = d
			queue[tail] = uint32(c + 1)
			tail++
		}
		if c >= SIDE && walls[c-SIDE] == 0 && dist[c-SIDE] < 0 {
			dist[c-SIDE] = d
			queue[tail] = uint32(c - SIDE)
			tail++
		}
		if c+SIDE < n && walls[c+SIDE] == 0 && dist[c+SIDE] < 0 {
			dist[c+SIDE] = d
			queue[tail] = uint32(c + SIDE)
			tail++
		}
	}
	var sum uint64
	for _, d := range dist {
		if d > 0 {
			sum += uint64(d)
		}
	}
	report("bfs-grid", t0, sum*31+uint64(tail))
}

// heapPush and heapPop keep a min-heap of `dist << 20 | node`.
func heapPush(a *[]uint64, x uint64) {
	*a = append(*a, x)
	h := *a
	i := len(h) - 1
	for i > 0 {
		p := (i - 1) / 2
		if h[p] <= h[i] {
			break
		}
		h[p], h[i] = h[i], h[p]
		i = p
	}
}

func heapPop(a *[]uint64) uint64 {
	h := *a
	top := h[0]
	last := h[len(h)-1]
	h = h[:len(h)-1]
	*a = h
	n := len(h)
	if n == 0 {
		return top
	}
	h[0] = last
	i := 0
	for {
		l := i*2 + 1
		if l >= n {
			break
		}
		m := l
		if l+1 < n && h[l+1] < h[l] {
			m = l + 1
		}
		if h[i] <= h[m] {
			break
		}
		h[i], h[m] = h[m], h[i]
		i = m
	}
	return top
}

func dijkstra() {
	r := NewRng(43)
	from := make([]uint32, EDGES)
	to := make([]uint32, EDGES)
	weight := make([]uint32, EDGES)
	start := make([]uint32, NODES+1)
	for e := 0; e < EDGES; e++ {
		u := uint32(r.Below(NODES))
		from[e] = u
		to[e] = uint32(r.Below(NODES))
		weight[e] = uint32(r.Below(100) + 1)
		start[int(u)+1]++
	}
	for i := 0; i < NODES; i++ {
		start[i+1] += start[i]
	}
	fill := make([]uint32, len(start))
	copy(fill, start)
	adj := make([]uint64, EDGES)
	for e := 0; e < EDGES; e++ {
		u := int(from[e])
		adj[fill[u]] = uint64(weight[e])<<32 | uint64(to[e])
		fill[u]++
	}
	var inf uint64 = 0xffffffffffff
	dist := make([]uint64, NODES)
	for i := range dist {
		dist[i] = inf
	}
	t0 := time.Now()
	heap := []uint64{}
	dist[0] = 0
	heapPush(&heap, 0)
	for len(heap) > 0 {
		top := heapPop(&heap)
		d := top >> 20
		u := int(top & 0xfffff)
		if d > dist[u] {
			continue
		}
		for k := int(start[u]); k < int(start[u+1]); k++ {
			v := int(adj[k] & 0xffffffff)
			nd := d + (adj[k] >> 32)
			if nd < dist[v] {
				dist[v] = nd
				heapPush(&heap, nd<<20|uint64(v))
			}
		}
	}
	var sum, reached uint64
	for _, d := range dist {
		if d != inf {
			sum += d
			reached++
		}
	}
	report("dijkstra", t0, sum*31+reached)
}

func find(p []uint32, x int) int {
	i := x
	for int(p[i]) != i {
		p[i] = p[p[i]]
		i = int(p[i])
	}
	return i
}

func unionFind() {
	n := 1000000
	p := make([]uint32, n)
	for i := range p {
		p[i] = uint32(i)
	}
	size := make([]uint32, n)
	for i := range size {
		size[i] = 1
	}
	r := NewRng(47)
	t0 := time.Now()
	sets := uint64(n)
	for k := 0; k < n*2; k++ {
		a := find(p, int(r.Below(uint64(n))))
		b := find(p, int(r.Below(uint64(n))))
		if a != b {
			if size[a] < size[b] {
				a, b = b, a
			}
			p[b] = uint32(a)
			size[a] += size[b]
			sets--
		}
	}
	var sum uint64
	for i := 0; i < n; i++ {
		sum += uint64(find(p, i))
	}
	report("union-find", t0, sum*31+sets)
}

func main() {
	sel := selected()
	if sel == 0 || sel == 1 {
		bfsGrid()
	}
	if sel == 0 || sel == 2 {
		dijkstra()
	}
	if sel == 0 || sel == 3 {
		unionFind()
	}
}
