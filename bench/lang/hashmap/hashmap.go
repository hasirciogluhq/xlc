// bench twin of hashmap.xl.
package main

import "fmt"

func main() {
	m := make(map[uint64]uint64)
	n := uint64(400000)
	for i := uint64(0); i < n; i++ {
		m[i*2654435761%1000003] = i
	}
	var sum uint64
	for round := uint64(0); round < 5; round++ {
		for i := uint64(0); i < n; i++ {
			if v, ok := m[(i+round)*2654435761%1000003]; ok {
				sum += v
			}
		}
	}
	fmt.Printf("%d %d\n", len(m), sum)
}
