/* The C side of calls.xl. Each function checks what it got and adds the number of a wrong argument to `wrong`. No libc. */

typedef __SIZE_TYPE__ size_t;

#if defined(_WIN32)
int _fltused = 0;
#endif

/* The compiler may call these for a large struct; volatile keeps it from turning the loops into calls of themselves. */
void *memcpy(void *to, const void *from, size_t n) {
    volatile unsigned char *d = to;
    const unsigned char *s = from;
    while (n--) *d++ = *s++;
    return to;
}
void *memset(void *to, int c, size_t n) {
    volatile unsigned char *d = to;
    while (n--) *d++ = (unsigned char)c;
    return to;
}

extern int wrong;
static void want(int ok, int number) { if (!ok && wrong == 0) wrong = number; }

typedef struct { unsigned char a; } Byte;
typedef struct { unsigned char a[3]; } Three;
typedef struct { short a; unsigned char b; } Packed3;
typedef struct { float a; int b; } FloatInt;
typedef struct { int a; float b; float c; } IntFloats;
typedef struct { double a; signed char b; } DoubleByte;
typedef struct { float a, b, c, d; } Hfa4;
typedef struct { float a[2]; Hfa4 rest; } Hfa6;
typedef struct { signed char a[17]; } Seventeen;
typedef struct { Byte a; Three b; unsigned int c; } Nested;

/* Small structs between numbers that use up the registers. */
FloatInt cMix(Byte a, double b, Three c, long long d, FloatInt e, IntFloats f, signed char g, Packed3 h, float i, Nested j, unsigned short k) {
    want(a.a == 200, 1);
    want(b == 1.5, 2);
    want(c.a[0] == 1 && c.a[1] == 2 && c.a[2] == 250, 3);
    want(d == -5000000000LL, 4);
    want(e.a == 2.5f && e.b == -7, 5);
    want(f.a == 9 && f.b == 0.5f && f.c == 0.25f, 6);
    want(g == -100, 7);
    want(h.a == -300 && h.b == 77, 8);
    want(i == 3.75f, 9);
    want(j.a.a == 4 && j.b.a[2] == 7 && j.c == 4000000000u, 10);
    want(k == 60000, 11);
    FloatInt r = {-8.5f, 123456789};
    return r;
}

/* Structs of floats alone, of up to four and of more, and one of 17 bytes. */
Hfa4 cFloats(Hfa4 a, float b, Hfa6 c, Hfa4 d, Hfa4 e, double f, Seventeen g, float h) {
    want(a.a == 1 && a.d == 4, 21);
    want(b == 5, 22);
    want(c.a[1] == 7 && c.rest.a == 8 && c.rest.d == 11, 23);
    want(d.b == 13 && d.d == 15, 24);
    want(e.a == 16 && e.c == 18, 25);
    want(f == 20, 26);
    want(g.a[0] == -1 && g.a[16] == -17, 27);
    want(h == 21, 28);
    Hfa4 r = {a.d, a.c, a.b, a.a};
    return r;
}

DoubleByte cDoubleByte(DoubleByte a) { DoubleByte r = {a.a * 2, (signed char)(a.b - 1)}; return r; }
Seventeen cSeventeen(int first) { Seventeen r; for (int i = 0; i < 17; i++) r.a[i] = (signed char)(first + i); return r; }

/* Narrow results: only the low bits count, the rest of the register may hold anything. */
signed char cNarrow(int x) { return (signed char)x; }
unsigned short cHalf(int x) { return (unsigned short)x; }
_Bool cBool(int x) { return x != 0; }

/* A callback with a struct, a float and a state, called from C. */
typedef long long (*Visit)(FloatInt item, float scale, void *state);
long long cEach(Visit visit, int count, void *state) {
    long long sum = 0;
    for (int i = 0; i < count; i++) {
        FloatInt item = {(float)i, i * 3};
        sum += visit(item, 0.5f, state);
    }
    return sum;
}

/* The xlang side, called with the same shapes. */
FloatInt xMix(Byte a, double b, Three c, long long d, FloatInt e, IntFloats f, signed char g, Packed3 h, float i, Nested j, unsigned short k);
Hfa4 xFloats(Hfa4 a, float b, Hfa6 c, Hfa4 d, Hfa4 e, double f, Seventeen g, float h);
DoubleByte xDoubleByte(DoubleByte a);
Seventeen xSeventeen(int first);
signed char xNarrow(int x);
unsigned short xHalf(int x);

void cCallsBack(void) {
    FloatInt m = xMix((Byte){200}, 1.5, (Three){{1, 2, 250}}, -5000000000LL, (FloatInt){2.5f, -7}, (IntFloats){9, 0.5f, 0.25f}, -100,
                      (Packed3){-300, 77}, 3.75f, (Nested){{4}, {{5, 6, 7}}, 4000000000u}, 60000);
    want(m.a == -8.5f && m.b == 123456789, 61);
    Seventeen g;
    for (int i = 0; i < 17; i++) g.a[i] = (signed char)(-1 - i);
    Hfa4 f = xFloats((Hfa4){1, 2, 3, 4}, 5, (Hfa6){{6, 7}, {8, 9, 10, 11}}, (Hfa4){12, 13, 14, 15}, (Hfa4){16, 17, 18, 19}, 20, g, 21);
    want(f.a == 4 && f.b == 3 && f.c == 2 && f.d == 1, 62);
    DoubleByte d = xDoubleByte((DoubleByte){1.25, -128});
    want(d.a == 2.5 && d.b == 127, 63);
    Seventeen s = xSeventeen(-8);
    want(s.a[0] == -8 && s.a[16] == 8, 64);
    want(xNarrow(200) == -56, 65);
    want(xHalf(-1) == 65535, 66);
}
