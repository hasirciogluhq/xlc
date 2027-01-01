// The C++ peer of win_cxx_exception.xl, built with clang-cl or cl.exe and /EHs. With /EHsc cl.exe takes it that
// no extern "C" function throws, and leaves out the destructor in `guarded`.
typedef void (*Callback)(int);

// The vtable of std::type_info, which every type descriptor names and nothing here calls: it comes from the
// static C runtime, and this program has none.
extern "C" const void *const typeInfoTable[1] = {nullptr};
#ifdef _M_IX86
#pragma comment(linker, "/alternatename:??_7type_info@@6B@=_typeInfoTable")
#else
#pragma comment(linker, "/alternatename:??_7type_info@@6B@=typeInfoTable")
#endif

// What the xlang program raises: the layout and the name are its own (win_cxx_exception.xl).
struct XlangPanic {
    const char *text;
};

static int alive = 0;
static int codes = 0; // the sum of `code` over the objects alive: a destructor given another address breaks it

struct Failure {
    int code;
    explicit Failure(int code) : code(code) { ++alive; codes += code; }
    Failure(const Failure &other) : code(other.code) { ++alive; codes += code; }
    ~Failure() { --alive; codes -= code; }
};

struct Other {
    long long word;
};

// Failure is not at the start of the object: a catch by it moves the pointer.
struct Derived : Other, Failure {
    explicit Derived(int code) : Other{-1}, Failure(code) {}
};

struct Guard {
    int *ran;
    ~Guard() { *ran += 1; }
};

extern "C" int aliveObjects() { return alive != 0 ? alive : codes; }
extern "C" void throwInt(int n) { throw n; }
extern "C" void throwFailure(int n) { throw Failure(n); }
extern "C" void throwDerived(int n) { throw Derived(n); }
extern "C" void throwOther(int n) { throw Other{n}; }

// A frame with a destructor between the raise and the catch.
extern "C" void guarded(Callback call, int n, int *ran) {
    Guard guard{ran};
    call(n);
}

extern "C" int catches(Callback call, int n) {
    try {
        call(n);
    } catch (int v) {
        return 1000 + v;
    } catch (const XlangPanic &p) {
        return 2000 + p.text[0];
    } catch (const Failure &f) {
        return 3000 + f.code;
    } catch (...) {
        return 4000;
    }
    return 0;
}

// Throws the caught exception again.
extern "C" void rethrows(Callback call, int n) {
    try {
        call(n);
    } catch (...) {
        throw;
    }
}
