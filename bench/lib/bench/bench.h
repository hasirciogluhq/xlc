// bench/lib for the C and C++ twins: the clock, the case line of bench.xl, its Rng and its case
// selector. A twin includes it first: `#include "../../lib/bench/bench.h"`. macOS and Linux only.
#pragma once
// glibc hides clock_gettime and getrusage under -std=c17 without it.
#ifndef _DEFAULT_SOURCE
#define _DEFAULT_SOURCE
#endif
#include <inttypes.h>
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/resource.h>
#include <time.h>

typedef uint8_t u8;
typedef uint16_t u16;
typedef uint32_t u32;
typedef uint64_t u64;
typedef int32_t i32;
typedef int64_t i64;
typedef double f64;
typedef size_t usize;

/// A start: the clock and the usage of the process.
typedef struct {
    struct timespec wall;
    struct rusage ru;
} Mark;

static inline Mark mark_now(void) {
    Mark m;
    getrusage(RUSAGE_SELF, &m.ru);
    clock_gettime(CLOCK_MONOTONIC, &m.wall);
    return m;
}

static inline i64 mark_us(struct timeval t) { return (i64)t.tv_sec * 1000000 + t.tv_usec; }

/// The case line of bench.xl's `report`, with the same fields in the same order.
static inline void report(const char *name, Mark m, u64 sum) {
    struct timespec now;
    clock_gettime(CLOCK_MONOTONIC, &now);
    struct rusage e;
    getrusage(RUSAGE_SELF, &e);
    const struct rusage *s = &m.ru;
    // ru_maxrss is in bytes on macOS and in KiB on Linux.
#ifdef __APPLE__
    i64 unit = 1;
#else
    i64 unit = 1024;
#endif
    i64 ns = ((i64)now.tv_sec - m.wall.tv_sec) * 1000000000 + (now.tv_nsec - m.wall.tv_nsec);
    i64 user = (mark_us(e.ru_utime) - mark_us(s->ru_utime)) * 1000;
    i64 sys = (mark_us(e.ru_stime) - mark_us(s->ru_stime)) * 1000;
    printf("case %s %" PRId64 " %" PRIu64 " cpu_ns=%" PRId64 " user_ns=%" PRId64 " sys_ns=%" PRId64 " rss_peak=%" PRId64
           " rss_grow=%" PRId64 " minflt=%ld majflt=%ld nvcsw=%ld nivcsw=%ld inblock=%ld oublock=%ld\n",
           name, ns, sum, user + sys, user, sys, (i64)e.ru_maxrss * unit, (i64)(e.ru_maxrss - s->ru_maxrss) * unit,
           e.ru_minflt - s->ru_minflt, e.ru_majflt - s->ru_majflt, e.ru_nvcsw - s->ru_nvcsw,
           e.ru_nivcsw - s->ru_nivcsw, e.ru_inblock - s->ru_inblock, e.ru_oublock - s->ru_oublock);
}

/// The case index of argv[1], 0 when there is none; `want(sel, k)`: whether case k runs.
static inline u64 selected(int argc, char **argv) { return argc > 1 ? strtoull(argv[1], NULL, 10) : 0; }
static inline bool want(u64 sel, u64 k) { return sel == 0 || sel == k; }

/// xorshift64*, the generator of bench.xl.
typedef struct {
    u64 s;
} Rng;

static inline Rng rng(u64 seed) {
    Rng r = {seed == 0 ? 0x9e3779b97f4a7c15u : seed};
    return r;
}

static inline u64 rng_next(Rng *r) {
    u64 x = r->s;
    x ^= x >> 12;
    x ^= x << 25;
    x ^= x >> 27;
    r->s = x;
    return x * 0x2545f4914f6cdd1du;
}

/// malloc that ends the program when there is no memory.
static inline void *alloc(usize n) {
    void *p = malloc(n ? n : 1);
    if (!p) abort();
    return p;
}

/// Keeps a value the optimizer could drop.
static inline void keep(const void *p) { __asm__ volatile("" : : "g"(p) : "memory"); }
