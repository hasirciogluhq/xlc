// bench twin of recursion.xl.
package main

import "fmt"

func fib(n uint64) uint64 {
	if n < 2 {
		return n
	}
	return fib(n-1) + fib(n-2)
}

func ack(m, n uint64) uint64 {
	if m == 0 {
		return n + 1
	}
	if n == 0 {
		return ack(m-1, 1)
	}
	return ack(m-1, ack(m, n-1))
}

func main() {
	total := fib(35) + ack(2, 3000) + ack(3, 8)
	fmt.Printf("%d\n", total)
}
