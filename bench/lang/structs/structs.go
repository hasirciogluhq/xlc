// bench twin of structs.xl.
package main

import "fmt"

type V2 struct {
	x, y int64
}

type Particle struct {
	pos, vel V2
}

func add(a, b V2) V2 {
	return V2{a.x + b.x, a.y + b.y}
}

func scale(a V2, k int64) V2 {
	return V2{a.x * k, a.y * k}
}

func bounce(p Particle) Particle {
	v := p.vel
	if p.pos.x < 0 || p.pos.x > 100000 {
		v = V2{-v.x, v.y}
	}
	if p.pos.y < 0 || p.pos.y > 100000 {
		v = V2{v.x, -v.y}
	}
	return Particle{add(p.pos, v), v}
}

func main() {
	var ps []Particle
	for i := int64(0); i < 1000; i++ {
		ps = append(ps, Particle{
			pos: V2{i * 97 % 100000, i * 31 % 100000},
			vel: scale(V2{i%13 - 6, i%7 - 3}, 3),
		})
	}
	for step := 0; step < 3000; step++ {
		for i := range ps {
			ps[i] = bounce(ps[i])
		}
	}
	var sum int64
	for _, p := range ps {
		sum += p.pos.x*3 + p.pos.y
	}
	fmt.Printf("%d\n", sum)
}
