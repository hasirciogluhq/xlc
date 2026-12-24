// The C peer of win_seh.xl, built with clang-cl: a `__try` above xlang frames, and values the C compiler
// keeps in callee-saved registers over the call, which the unwind of those frames must restore.
#include <stddef.h>

typedef void (*Callback)(int);
extern unsigned long __cdecl _exception_code(void);

static volatile int seed = 3;

// 0 when the exception came here with its code and every kept value is right.
int sehGuard(Callback call, unsigned long code) {
    long long a = seed * 1001LL, b = seed * 1002LL, c = seed * 1003LL, d = seed * 1004LL, e = seed * 1005LL;
    double x = seed * 1.25, y = seed * 2.25, z = seed * 3.25;
    int caught = 0;
    for (int i = 0; i < seed; i++) {
        __try {
            call(i);
            return 1;
        } __except (_exception_code() == code ? 1 : 0) {
            caught++;
        }
        a += i; b += i; c += i; d += i; e += i;
        x += i; y += i; z += i;
    }
    if (caught != 3) return 2;
    if (a != 3006 || b != 3009 || c != 3012 || d != 3015 || e != 3018) return 3;
    if (x != 6.75 || y != 9.75 || z != 12.75) return 4;
    return 0;
}

// The values of the caller stay in registers here, over a function that catches: a frame of xlang between
// the raise and the catch that lost them would show.
int sehRun(Callback call, unsigned long code) {
    long long a = seed * 11LL, b = seed * 12LL, c = seed * 13LL;
    double x = seed * 0.5;
    int r = sehGuard(call, code);
    if (r) return r;
    r = sehGuard(call, code);
    if (r) return 10 + r;
    if (a != 33 || b != 36 || c != 39 || x != 1.5) return 5;
    return 0;
}
