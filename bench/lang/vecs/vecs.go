// bench twin of vecs.xl.
package main

import "fmt"

func vectors(rounds uint64) uint64 {
	var sum uint64
	for r := uint64(0); r < rounds; r++ {
		var v []uint64
		for i := uint64(0); i < 20000; i++ {
			v = append(v, i*r+7)
		}
		for i := 0; i < len(v); i++ {
			sum += v[i]
		}
		for len(v) > 10000 {
			sum += v[len(v)-1]
			v = v[:len(v)-1]
		}
	}
	return sum
}

func strings(rounds uint64) uint64 {
	var count uint64
	for r := uint64(0); r < rounds; r++ {
		var s []byte
		for i := uint64(0); i < 5000; i++ {
			s = append(s, byte(uint64('a')+(i+r)%26))
			if i%7 == 0 {
				s = append(s, " xl"...)
			}
		}
		for i := 0; i < len(s); i++ {
			if s[i] == 'x' {
				count += uint64(i)
			}
		}
	}
	return count
}

func main() {
	total := vectors(800) + strings(800)
	fmt.Printf("%d\n", total)
}
