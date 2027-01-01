/* The C side of win_conventions.xl: each function has the convention that the xlang side declares. */
struct Pair { int a, b; };
struct Triple { int a, b, c; };

int __stdcall addStd(int a, long long b, int c) { return a * 100 + (int)b * 10 + c; }
int __fastcall addFast(int a, int b, int c, int d) { return a * 1000 + b * 100 + c * 10 + d; }
double __fastcall mixFast(double x, long long wide, char a, short b) { return x + (double)wide * a - b; }
struct Triple __stdcall tripleStd(int a, struct Pair p) { struct Triple t = { a, p.a, p.b }; return t; }
struct Triple __fastcall tripleFast(int a, int b) { struct Triple t = { a, b, a + b }; return t; }
struct Pair __fastcall pairFast(int a, struct Pair p, int b) { struct Pair r = { a + p.a, b + p.b }; return r; }

/* What the xlang side exports. */
int __stdcall backStd(struct Pair p, long long wide);
int __fastcall backFast(int a, double x, int b, int c);
struct Triple __fastcall backTriple(int a, int b, int c);

typedef int(__stdcall *StdCall)(int, int, int);
typedef int(__fastcall *FastCall)(int, int, int);

/* A callee that popped too little or too much would move the stack between the calls of this loop. */
int callBack(StdCall s, FastCall f) {
    int sum = 0;
    for (int i = 0; i < 1000; i++) sum += s(i, 2, 3) - f(i, 2, 3);
    return sum;
}

int checkBack(void) {
    struct Pair p = { 4, 5 };
    if (backStd(p, 6) != 456) return 1;
    if (backFast(1, 0.5, 2, 3) != 1235) return 2;
    struct Triple t = backTriple(7, 8, 9);
    return t.a == 7 && t.b == 8 && t.c == 9 ? 0 : 3;
}
