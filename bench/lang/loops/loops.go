// bench twin of loops.xl.
package main

import "fmt"

func collatz(n uint64) uint64 {
	x := n
	var steps uint64
	for x != 1 {
		if x%2 == 0 {
			x /= 2
		} else {
			x = 3*x + 1
		}
		steps++
	}
	return steps
}

func mac(n uint64) uint64 {
	var acc uint64
	for i := uint64(0); i < n; i++ {
		for j := uint64(0); j < n; j++ {
			acc += (i * j) ^ (i + j)
		}
	}
	return acc
}

func main() {
	var total uint64
	for n := uint64(1); n < 1500000; n++ {
		total += collatz(n)
	}
	total += mac(3000)
	fmt.Printf("%d\n", total)
}
