// The C++ side of win_ucrt_cpp.xl, built with the defaults of cl.exe: /GS, exceptions, run-time types. No header of the
// runtime is needed: what it calls is declared here.
typedef decltype(sizeof 0) size_t;
extern "C" __declspec(dllimport) int puts(const char *);

namespace std {
// The layout and the names of the classes that `new` throws.
class exception {
public:
    virtual ~exception() {}
    virtual const char *what() const { return text ? text : "none"; }
private:
    const char *text;
    bool owned;
};
class bad_alloc : public exception {};
struct nothrow_t {};
enum class align_val_t : size_t {};
} // namespace std

void *operator new[](size_t, const std::nothrow_t &) noexcept;
void *operator new(size_t, std::align_val_t, const std::nothrow_t &) noexcept;
void operator delete(void *, std::align_val_t, const std::nothrow_t &) noexcept;
static const std::nothrow_t nothing;

static int steps;
struct Step {
    int by;
    Step(int by) : by(by) {}
    ~Step() { steps += by; }
};

struct Shape { virtual ~Shape() {} virtual int corners() { return 0; } };
struct Square : Shape { int corners() override { return 4; } };
struct Circle : Shape {};

struct Failure { int code; };
struct Worse : Failure { Worse() { code = 9; } };

static __declspec(noinline) void fails(int how) {
    Step a(1);
    if (how == 1) throw 5;
    if (how == 2) throw Worse();
    Step b(10);
    if (how == 3) throw "text";
}

static __declspec(noinline) int caught(int how) {
    try {
        fails(how);
    } catch (int v) {
        return v;
    } catch (Failure &f) {
        return f.code;
    } catch (...) {
        return 3;
    }
    return 0;
}

static int rethrown() {
    try {
        try { fails(2); } catch (Failure &) { throw; }
    } catch (Worse &w) {
        return w.code;
    }
    return 0;
}

static int made;
struct Once { int v; Once() : v(7) { made++; } ~Once() { puts("once is gone"); } };
static __declspec(noinline) int once() { static Once o; return o.v; }

struct Global { int v; Global() : v(21) {} ~Global() { puts("global is gone"); } };
static Global global;

// An array on the stack whose address goes out: a function with a cookie.
extern "C" __declspec(dllimport) char *_itoa(int, char *, int);
static __declspec(noinline) int withArray(int n) {
    char room[64];
    _itoa(n, room, 10);
    Step a(100);
    if (n == 3) throw 6;
    return room[0];
}

// The same in a function with `__try`, whose handler checks the cookie too.
extern "C" __declspec(dllimport) void __stdcall RaiseException(unsigned long, unsigned long, unsigned long, const size_t *);
static __declspec(noinline) int triedArray(int n) {
    char room[64];
    __try {
        _itoa(n, room, 10);
        if (n == 3) RaiseException(0xe0000001, 0, 0, 0);
    } __except (1) {
        return room[0] + 1;
    }
    return room[0];
}

// Writes over the cookie: the check ends the program before the return.
extern "C" int cppSmash(int n) {
    char room[16];
    _itoa(n, room, 10);
    for (int i = 0; i < 64; i++) ((volatile char *)room)[i] = (char)n;
    return room[0] ? 43 : 44;
}

static volatile size_t huge = (size_t)-1 / 2;
static volatile int many = 9;
static char *volatile kept;

static int elements;
struct Part {
    Part() { if (++elements == 4) throw 4; }
    ~Part() { steps++; }
};
static Part *volatile manyParts;

struct alignas(64) Wide { char room[64]; };

// An array that is copied with its elements, of which the third copy throws.
static int copies;
struct Copied {
    int v;
    Copied() : v(1) {}
    Copied(const Copied &o) : v(o.v + 1) { if (++copies == 3) throw 8; }
    ~Copied() { steps++; }
};
struct Several { Copied all[5]; };

struct alignas(32) Aligned {
    double d[4];
    ~Aligned() { steps += (size_t)this % 32 ? 1000 : 1; }
};

// A function with an aligned variable and a `catch`.
static __declspec(noinline) int alignedFrame(int how) {
    Aligned a;
    a.d[how] = how;
    try {
        Aligned b;
        b.d[how] = a.d[how];
        fails(how);
    } catch (int v) {
        return v + (int)a.d[1];
    }
    return 3;
}

// The same that an exception only passes.
static __declspec(noinline) int alignedPassed(int how) {
    Aligned a;
    a.d[how] = how;
    fails(how);
    return (int)a.d[how];
}

// Numbers of 64 bits and floats: on i686 functions of the runtime change one into the other. `most`, `odd` and `half` are
// a little above the middle of two floats or doubles: rounded twice, they come out one too low. clang-cl calls no function
// but uses the x87, which rounds twice in the emulation of Windows on Arm.
static volatile double wide = 9223372036854777856.0;
static volatile float narrow = -7.9f;
static volatile long long below = -3000000000LL, most = 0x4000004000000001LL;
static volatile unsigned long long above = 0xfffffffffffff800ULL, odd = 0x8000008000000001ULL, half = 0x8000000000000401ULL;
static __declspec(noinline) bool numbers() {
#ifndef __clang__
    if ((float)odd != 9223373136366403584.0f || (float)most != 4611686568183201792.0f) return false;
    if ((double)half != 9223372036854777856.0) return false;
#endif
    return (unsigned long long)wide == 0x8000000000000800ULL && (long long)narrow == -7 && (double)below == -3e9 &&
           (float)below == -3e9f && (double)above == 18446744073709549568.0 && (below >> 3) == -375000000LL &&
           (unsigned long long)above / 3 % 1000 == 522;
}

// A variable of each thread with a constructor and a destructor. `ended` counts what threads gave back.
extern "C" __declspec(dllimport) void *__stdcall CreateThread(void *, size_t, unsigned long(__stdcall *)(void *), void *, unsigned long, void *);
extern "C" __declspec(dllimport) unsigned long __stdcall WaitForSingleObject(void *, unsigned long);
static volatile int ended;
struct Own {
    int v;
    bool first;
    Own() : v(5), first(false) {}
    ~Own() {
        ended += v;
        if (first) puts("thread is gone");
    }
};
thread_local Own own;
thread_local Own *self = &own;
static unsigned long __stdcall other(void *p) {
    if (self != &own || own.v != 5 || p == &own) return 1;
    own.v = 30;
    return 0;
}

static int threads() {
    own.v = 7;
    own.first = true;
    void *t = CreateThread(nullptr, 0, other, &own, 0, nullptr);
    WaitForSingleObject(t, (unsigned long)-1);
    return own.v == 7 && ended == 30;
}

// 42, or the number of the check that failed.
extern "C" int cppWork() {
    if (global.v != 21) return 1;
    if (caught(0) != 0 || steps != 11) return 2;
    if (caught(1) != 5 || steps != 12) return 3;
    if (caught(2) != 9 || caught(3) != 3 || steps != 24) return 4;
    if (rethrown() != 9) return 5;
    if (once() + once() != 14 || made != 1) return 6;
    Shape *s = new Square, *c = new Circle;
    Square *q = dynamic_cast<Square *>(s);
    if (!q || q->corners() != 4 || dynamic_cast<Square *>(c)) return 7;
    delete s;
    delete c;
    steps = 0;
    if (withArray(2) != '2' || steps != 100) return 8;
    try {
        withArray(3);
        return 9;
    } catch (int v) {
        if (v != 6 || steps != 200) return 10;
    }
    try {
        kept = new char[huge];
        return 11;
    } catch (std::bad_alloc &e) {
        const char *w = e.what();
        if (w[0] != 'b' || !dynamic_cast<std::bad_alloc *>((std::exception *)&e)) return 12;
    }
    if (triedArray(2) != '2' || triedArray(3) != '4') return 18;
    kept = new char[100];
    kept[99] = 1;
    delete[] kept;
    // The array that throws at its fourth element destroys the three that are there.
    steps = 0;
    elements = 0;
    try {
        manyParts = new Part[many];
        return 13;
    } catch (int v) {
        if (v != 4 || steps != 3) return 14;
    }
    elements = -100;
    manyParts = new Part[many];
    delete[] manyParts;
    if (steps != 3 + 9) return 15;
    kept = new (nothing) char[huge];
    if (kept) return 16;
    Wide *w = new Wide;
    kept = (char *)w;
    if ((size_t)kept % 64) return 17;
    delete w;
    w = new (std::align_val_t(64), nothing) Wide;
    if (!w || (size_t)w % 64) return 19;
    delete w;
    steps = 0;
    try {
        Several from;
        Several *to = new Several(from);
        return to->all[0].v;
    } catch (int v) {
        // The two copies and the five of `from`.
        if (v != 8 || steps != 7) return 20;
    }
    steps = 0;
    if (alignedFrame(1) != 6 || steps != 3) return 21;
    try {
        if (alignedPassed(0) != 0 || steps != 15) return 24;
        alignedPassed(1);
        return 25;
    } catch (int v) {
        if (v != 5 || steps != 17) return 26;
    }
    if (!numbers()) return 22;
    if (!threads()) return 23;
    puts("work");
    return 42;
}
