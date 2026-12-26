/* e2e peer of c_abi.xl: C functions that take and return structs by value, compiled by the host C
 * compiler, plus `c_abi_run`, which calls the xlang `export(c)` functions the same way. Every struct
 * picks a different rule of the target's C convention (see src/codegen/arm64/isel/conv.xl and
 * src/codegen/arm32/isel/conv.xl). No
 * libc: the program starts in xlang and links only these functions. */

struct Pair { int a, b; };                  /* 8 bytes of integers */
struct Vec2 { float x, y; };                /* 8 bytes of floats: SSE / HFA / one integer register */
struct Mixed { long long n; double d; };    /* INTEGER + SSE */
struct Rgb { unsigned char r, g, b; };      /* 3 bytes: not a power of two */
struct Tri { float x, y, z; };              /* 12 bytes of floats */
struct Quad { double a, b, c, d; };         /* 32 bytes: an HFA on arm64, memory on x86-64 */
struct Big { long long a, b, c, d; };       /* 32 bytes: memory everywhere */
struct Two64 { long long a, b; };           /* two registers or none */
struct Point { double x, y; };
struct Rect { struct Point o, s; };         /* four doubles, two structs deep: an HFA on arm64 */
struct Nest3 { float a; struct Vec2 rest; };/* three floats, 1 + 2: an HFA */
struct Floats4 { float v[4]; };             /* an array of floats: an HFA */
struct Uneven { struct Vec2 a; double d; }; /* two float types: no HFA */
struct Five { struct Tri a; struct Vec2 b; };/* five floats: no HFA, over 16 bytes */

/* The MSVC CRT defines the float marker that a float use references; with no CRT the peer does. */
#if defined(_WIN32)
int _fltused = 0;
#endif

/* The stdlib provides these to xlang programs (xl-std/mem); this one has no stdlib. Volatile, so the
 * C compiler does not turn the loops back into calls of themselves. */
typedef __SIZE_TYPE__ size_t;
void *memset(void *dest, int c, size_t n) {
    volatile unsigned char *d = dest;
    while (n--) *d++ = (unsigned char)c;
    return dest;
}
void *memcpy(void *dest, const void *src, size_t n) {
    volatile unsigned char *d = dest;
    const unsigned char *s = src;
    while (n--) *d++ = *s++;
    return dest;
}

struct Pair cPair(struct Pair p) { struct Pair r = {p.a * 10, p.b * 10}; return r; }
struct Vec2 cVec2(struct Vec2 v) { struct Vec2 r = {v.y, v.x}; return r; }
struct Mixed cMixed(struct Mixed m) { struct Mixed r = {m.n + 1, m.d * 2}; return r; }
struct Rgb cRgb(struct Rgb c) { struct Rgb r = {(unsigned char)(c.b + 10), c.g, (unsigned char)(c.r + 10)}; return r; }
struct Tri cTri(struct Tri t) { struct Tri r = {t.z, t.y, t.x}; return r; }
struct Quad cQuad(struct Quad q) { struct Quad r = {q.d, q.c, q.b, q.a}; return r; }
struct Big cBig(struct Big b) { struct Big r = {b.d, b.c, b.b, b.a + 100}; return r; }

struct Rect cRect(struct Rect r) { struct Rect out = {r.s, r.o}; return out; }
struct Nest3 cNest3(struct Nest3 n) { struct Nest3 r = {n.rest.y, {n.rest.x, n.a}}; return r; }
struct Floats4 cFloats4(struct Floats4 f) { struct Floats4 r = {{f.v[3], f.v[2], f.v[1], f.v[0]}}; return r; }
struct Uneven cUneven(struct Uneven u) { struct Uneven r = {{u.a.y, u.a.x}, u.d * 2}; return r; }
struct Five cFive(struct Five f) { struct Five r = {{f.b.y, f.b.x, f.a.z}, {f.a.y, f.a.x}}; return r; }

/* An HFA that no longer fits the float registers goes to the stack whole, and no later float takes
 * the registers left. */
int cLateRect(double d0, double d1, double d2, double d3, double d4, double d5, struct Rect r, double last) {
    if (d0 + d1 + d2 + d3 + d4 + d5 != 3.0) return 1;
    if (r.o.x != 1.0 || r.o.y != 2.0 || r.s.x != 3.0 || r.s.y != 4.0) return 2;
    if (last != 9.0) return 3;
    return 0;
}
/* The same behind a float already on the stack, where Apple aligns the HFA to its member. */
int cLateNest(double d0, double d1, double d2, double d3, double d4, double d5, double d6, double d7,
              float x, struct Nest3 n, float y) {
    if (d0 + d1 + d2 + d3 + d4 + d5 + d6 + d7 != 4.0) return 1;
    if (x != 5.0f) return 2;
    if (n.a != 1.0f || n.rest.x != 2.0f || n.rest.y != 3.0f) return 3;
    if (y != 6.0f) return 4;
    return 0;
}

/* Registers run out: the struct goes to the stack whole, and (SysV) a later integer still takes the
 * last free register. Each value is one digit of the result, so any misplaced argument shows. */
long long cSpill5(long long a, long long b, long long c, long long d, long long e, struct Two64 p, long long f) {
    return a * 10000000 + b * 1000000 + c * 100000 + d * 10000 + e * 1000 + p.a * 100 + p.b * 10 + f;
}
long long cSpill7(long long a, long long b, long long c, long long d, long long e, long long g, long long h,
                  struct Two64 p, long long f) {
    return a * 100000000 + b * 10000000 + c * 1000000 + d * 100000 + e * 10000 + g * 1000 + h * 100 + p.a * 10 + p.b + f;
}

/* Arguments past the registers: eight integers and eight doubles fill x0-x7 and d0-d7, so the
 * rest go to the stack. Apple arm64 packs them at their own size and alignment (s1 at 0, s2 at 2,
 * f1 at 4, s4 at 8, f2 at 16, u1 at 24); AAPCS64 on Linux and Windows gives each an 8-byte slot.
 * 0 when every argument arrived, else the number of the first wrong one. */
int cStack(long long a0, long long a1, long long a2, long long a3, long long a4, long long a5, long long a6,
           long long a7, double d0, double d1, double d2, double d3, double d4, double d5, double d6, double d7,
           signed char s1, short s2, float f1, int s4, double f2, unsigned char u1) {
    if (a0 + a1 + a2 + a3 + a4 + a5 + a6 + a7 != 36) return 1;
    if (d0 + d1 + d2 + d3 + d4 + d5 + d6 + d7 != 4.0) return 2;
    if (s1 != -3) return 3;
    if (s2 != 300) return 4;
    if (f1 != 2.5f) return 5;
    if (s4 != 70000) return 6;
    if (f2 != 0.25) return 7;
    if (u1 != 200) return 8;
    return 0;
}

/* Narrow integers: the caller widens them (zeroext/signext). */
int cWiden(signed char a, unsigned char b, short c, _Bool d) { return a + b + c + (d ? 1000 : 0); }
signed char cNarrow(void) { return -5; }

/* The xlang side of the same shapes. */
struct Pair xlPair(struct Pair p);
struct Vec2 xlVec2(struct Vec2 v);
struct Mixed xlMixed(struct Mixed m);
struct Rgb xlRgb(struct Rgb c);
struct Tri xlTri(struct Tri t);
struct Quad xlQuad(struct Quad q);
struct Big xlBig(struct Big b);
long long xlSpill5(long long a, long long b, long long c, long long d, long long e, struct Two64 p, long long f);
long long xlSpill7(long long a, long long b, long long c, long long d, long long e, long long g, long long h,
                   struct Two64 p, long long f);
short xlSmall(signed char a, unsigned short b);
int xlStack(long long a0, long long a1, long long a2, long long a3, long long a4, long long a5, long long a6,
            long long a7, double d0, double d1, double d2, double d3, double d4, double d5, double d6, double d7,
            signed char s1, short s2, float f1, int s4, double f2, unsigned char u1);

struct Rect xlRect(struct Rect r);
struct Nest3 xlNest3(struct Nest3 n);
struct Floats4 xlFloats4(struct Floats4 f);
struct Uneven xlUneven(struct Uneven u);
struct Five xlFive(struct Five f);
int xlLateRect(double d0, double d1, double d2, double d3, double d4, double d5, struct Rect r, double last);
int xlLateNest(double d0, double d1, double d2, double d3, double d4, double d5, double d6, double d7,
               float x, struct Nest3 n, float y);

double xlChurn(double x, long long n);

/* The nested shapes, called in xlang; the number of the first wrong call, 0 for none. */
static int nested(void) {
    struct Rect r = xlRect((struct Rect){{1.0, 2.0}, {3.0, 4.0}});
    if (r.o.x != 3.0 || r.o.y != 4.0 || r.s.x != 1.0 || r.s.y != 2.0) return 131;
    struct Nest3 n = xlNest3((struct Nest3){1.0f, {2.0f, 3.0f}});
    if (n.a != 3.0f || n.rest.x != 2.0f || n.rest.y != 1.0f) return 132;
    struct Floats4 f = xlFloats4((struct Floats4){{1.0f, 2.0f, 3.0f, 4.0f}});
    if (f.v[0] != 4.0f || f.v[1] != 3.0f || f.v[2] != 2.0f || f.v[3] != 1.0f) return 133;
    struct Uneven u = xlUneven((struct Uneven){{1.0f, 2.0f}, 0.25});
    if (u.a.x != 2.0f || u.a.y != 1.0f || u.d != 0.5) return 134;
    struct Five v = xlFive((struct Five){{1.0f, 2.0f, 3.0f}, {4.0f, 5.0f}});
    if (v.a.x != 5.0f || v.a.y != 4.0f || v.a.z != 3.0f || v.b.x != 2.0f || v.b.y != 1.0f) return 135;
    if (xlLateRect(0.5, 0.5, 0.5, 0.5, 0.5, 0.5, (struct Rect){{1.0, 2.0}, {3.0, 4.0}}, 9.0) != 0) return 136;
    if (xlLateNest(0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 5.0f, (struct Nest3){1.0f, {2.0f, 3.0f}}, 6.0f) != 0)
        return 137;
    return 0;
}

/* Doubles the compiler keeps in registers across the call where the convention has callee-saved ones
 * (xmm6-15 on Windows x86-64, d8-15 on arm64). */
static int keeps(const volatile double *v) {
    double a = v[0], b = v[1], c = v[2], d = v[3], e = v[4], f = v[5], g = v[6], h = v[7], i = v[8], j = v[9];
    double r = xlChurn(a, 3) + xlChurn(b, 3);
    return a == v[0] && b == v[1] && c == v[2] && d == v[3] && e == v[4] && f == v[5] && g == v[6] && h == v[7] &&
           i == v[8] && j == v[9] && r == xlChurn(v[0], 3) + xlChurn(v[1], 3);
}

/* 0 when every call came back right, else the number of the first wrong one. */
int c_abi_run(void) {
    static const volatile double kept[10] = {1.5, 2.5, 3.5, 4.5, 5.5, 6.5, 7.5, 8.5, 9.5, 10.5};
    if (!keeps(kept)) return 111;
    struct Pair p = xlPair((struct Pair){3, 4});
    if (p.a != 4 || p.b != 3) return 101;
    struct Vec2 v = xlVec2((struct Vec2){1.5f, 2.25f});
    if (v.x != 3.75f || v.y != 0.75f) return 102;
    struct Mixed m = xlMixed((struct Mixed){41, 0.25});
    if (m.n != 42 || m.d != 0.5) return 103;
    struct Rgb c = xlRgb((struct Rgb){1, 2, 3});
    if (c.r != 2 || c.g != 3 || c.b != 4) return 104;
    struct Tri t = xlTri((struct Tri){1.0f, 2.0f, 3.0f});
    if (t.x != 2.0f || t.y != 4.0f || t.z != 6.0f) return 105;
    struct Quad q = xlQuad((struct Quad){1.0, 2.0, 3.0, 4.0});
    if (q.a != 10.0 || q.b != 1.0 || q.c != 2.0 || q.d != 3.0) return 106;
    struct Big b = xlBig((struct Big){1, 2, 3, 4});
    if (b.a != 10 || b.b != 2 || b.c != 3 || b.d != 4) return 107;
    if (xlSpill5(1, 2, 3, 4, 5, (struct Two64){6, 7}, 8) != 12345678) return 108;
    if (xlSpill7(1, 2, 3, 4, 5, 6, 7, (struct Two64){8, 9}, 1) != 123456790) return 109;
    if (xlSmall(-3, 60000) != (short)(60000 - 3)) return 110;
    int s = xlStack(1, 2, 3, 4, 5, 6, 7, 8, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, -3, 300, 2.5f, 70000, 0.25, 200);
    if (s != 0) return 120 + s;
    return nested();
}
