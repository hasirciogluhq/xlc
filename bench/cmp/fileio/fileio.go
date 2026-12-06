// cmp twin of fileio.xl.
package main

import (
	"encoding/binary"
	"fmt"
	"os"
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

const CHUNK = 65536
const CHUNKS = 2048
const SMALL_FILES = 2000
const SMALL_SIZE = 1024
const SMALL_WRITES = 100000
const RECORD = 64
const LINES = 2000000

func pattern(i int) uint64 {
	return uint64(i) * 0x9e3779b97f4a7c15
}

func fnvWords(h uint64, p []byte) uint64 {
	x := h
	for i := 0; i < len(p)/8; i++ {
		x = (x ^ binary.LittleEndian.Uint64(p[i*8:])) * 0x100000001b3
	}
	return x
}

func writeAll(f *os.File, p []byte) uint64 {
	done := 0
	for done < len(p) {
		w, err := f.Write(p[done:])
		if w <= 0 || err != nil {
			return uint64(done + w)
		}
		done += w
	}
	return uint64(done)
}

func readFull(f *os.File, p []byte) int {
	got := 0
	for got < len(p) {
		r, _ := f.Read(p[got:])
		if r <= 0 {
			return got
		}
		got += r
	}
	return got
}

func chunk(first int) []byte {
	p := make([]byte, CHUNK)
	for i := 0; i < CHUNK/8; i++ {
		binary.LittleEndian.PutUint64(p[i*8:], pattern(first+i))
	}
	return p
}

func must(f *os.File, err error) *os.File {
	if err != nil {
		panic(err)
	}
	return f
}

func writeSeq(path string, buf []byte) uint64 {
	f := must(os.Create(path))
	var total uint64
	for k := 0; k < CHUNKS; k++ {
		binary.LittleEndian.PutUint64(buf, uint64(k))
		total += writeAll(f, buf)
	}
	f.Close()
	return total
}

func writeSeqCase() {
	path := "seq-w.tmp"
	buf := chunk(0)
	t0 := time.Now()
	total := writeSeq(path, buf)
	sum := total + fnvWords(0xcbf29ce484222325, buf)
	report("write-seq", t0, sum)
	os.Remove(path)
}

func readSeqCase() {
	path := "seq-r.tmp"
	buf := chunk(0)
	writeSeq(path, buf)
	t0 := time.Now()
	f := must(os.Open(path))
	var h uint64 = 0xcbf29ce484222325
	var total uint64
	for {
		n := readFull(f, buf)
		if n == 0 {
			break
		}
		h = fnvWords(h, buf[:n-n%8])
		total += uint64(n)
	}
	f.Close()
	report("read-seq", t0, h+total)
	os.Remove(path)
}

func smallFilesCase() {
	buf := chunk(7)
	t0 := time.Now()
	var total uint64
	for i := 0; i < SMALL_FILES; i++ {
		f := must(os.Create("small-" + strconv.Itoa(i) + ".tmp"))
		buf[0] = byte(i)
		total += writeAll(f, buf[:SMALL_SIZE])
		f.Close()
	}
	var removed uint64
	for i := 0; i < SMALL_FILES; i++ {
		if os.Remove("small-"+strconv.Itoa(i)+".tmp") == nil {
			removed++
		}
	}
	report("small-files", t0, total*1000+removed)
}

func smallWritesCase() {
	path := "writes.tmp"
	buf := chunk(11)
	t0 := time.Now()
	f := must(os.Create(path))
	var total uint64
	for i := 0; i < SMALL_WRITES; i++ {
		buf[0] = byte(i)
		total += writeAll(f, buf[:RECORD])
	}
	f.Close()
	report("small-writes", t0, total+fnvWords(0xcbf29ce484222325, buf[:RECORD]))
	os.Remove(path)
}

func linesCase() {
	path := "lines.tmp"
	r := newRng(9)
	nums := make([]uint64, LINES)
	for i := range nums {
		nums[i] = r.below(1000000000000)
	}
	buf := make([]byte, CHUNK)
	t0 := time.Now()
	f := must(os.Create(path))
	var written uint64
	used := 0
	var digits [24]byte
	for i := 0; i < LINES; i++ {
		if used+24 > CHUNK {
			written += writeAll(f, buf[:used])
			used = 0
		}
		v := nums[i]
		d := 0
		for {
			digits[d] = '0' + byte(v%10)
			d++
			v /= 10
			if v == 0 {
				break
			}
		}
		for d > 0 {
			d--
			buf[used] = digits[d]
			used++
		}
		buf[used] = '\n'
		used++
	}
	written += writeAll(f, buf[:used])
	f.Close()
	var sum, count, cur uint64
	f = must(os.Open(path))
	for {
		n, _ := f.Read(buf)
		if n <= 0 {
			break
		}
		for i := 0; i < n; i++ {
			c := buf[i]
			if c == '\n' {
				sum += cur
				count++
				cur = 0
			} else {
				cur = cur*10 + uint64(c-'0')
			}
		}
	}
	f.Close()
	report("lines", t0, sum+count+written)
	os.Remove(path)
}

func main() {
	var sel uint64
	if len(os.Args) > 1 {
		sel, _ = strconv.ParseUint(os.Args[1], 10, 64)
	}
	want := func(k uint64) bool { return sel == 0 || sel == k }
	if want(1) {
		writeSeqCase()
	}
	if want(2) {
		readSeqCase()
	}
	if want(3) {
		smallFilesCase()
	}
	if want(4) {
		smallWritesCase()
	}
	if want(5) {
		linesCase()
	}
}
