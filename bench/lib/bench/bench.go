// bench/lib for the Go twins: the clock and the case line of bench.xl. The harness builds a
// program together with this file; the program takes a start with `markNow()` and reports with
// `reportMark`. macOS and Linux only.
package main

import (
	"fmt"
	"runtime"
	"syscall"
	"time"
)

// mark is a start: the clock and the usage of the process.
type mark struct {
	wall time.Time
	ru   syscall.Rusage
}

func usage() syscall.Rusage {
	var ru syscall.Rusage
	syscall.Getrusage(syscall.RUSAGE_SELF, &ru)
	return ru
}

func markNow() mark {
	ru := usage()
	return mark{time.Now(), ru}
}

// reportMark prints the case line of bench.xl's `report`, with the same fields in the same order.
func reportMark(name string, m mark, sum uint64) {
	ns := time.Since(m.wall).Nanoseconds()
	e := usage()
	s := m.ru
	// ru_maxrss is in bytes on macOS and in KiB on Linux.
	unit := int64(1024)
	if runtime.GOOS == "darwin" {
		unit = 1
	}
	user := e.Utime.Nano() - s.Utime.Nano()
	sys := e.Stime.Nano() - s.Stime.Nano()
	fmt.Printf("case %s %d %d cpu_ns=%d user_ns=%d sys_ns=%d rss_peak=%d rss_grow=%d minflt=%d majflt=%d nvcsw=%d nivcsw=%d inblock=%d oublock=%d\n",
		name, ns, sum, user+sys, user, sys, int64(e.Maxrss)*unit, int64(e.Maxrss-s.Maxrss)*unit,
		e.Minflt-s.Minflt, e.Majflt-s.Majflt, e.Nvcsw-s.Nvcsw, e.Nivcsw-s.Nivcsw, e.Inblock-s.Inblock, e.Oublock-s.Oublock)
}
