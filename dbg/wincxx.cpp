// The C++ peer of wincxx.xl, built with clang-cl or cl.exe and /EHs, without the C++ library: `std::exception` is declared here with the
// layout and the names of the one of MSVC.
typedef void (*Callback)(int);

extern "C" const void *const typeInfoTable[1] = {nullptr};
#pragma comment(linker, "/alternatename:??_7type_info@@6B@=typeInfoTable")

namespace std {
class exception {
public:
    explicit exception(const char *text) : text(text), owned(false) { ++alive; }
    exception(const exception &other) : text(other.text), owned(false) { ++alive; }
    virtual ~exception() { --alive; text = nullptr; }
    virtual const char *what() const { return text; }
    static int alive;

private:
    const char *text;
    bool owned;
};
int exception::alive = 0;
}

// Never allocated with new; the deleting destructor names one of them.
void operator delete(void *) noexcept {}
void operator delete(void *, unsigned long long) noexcept {}

struct Tag {
    long long word;
};

// `std::exception` is not at the start of the object, and `what` is overridden.
class Failure : public Tag, public std::exception {
public:
    Failure() : Tag{-1}, exception("unused") {}
    const char *what() const override { return word == -1 ? "failure" : "wrong object"; }
};

class Shared : public virtual std::exception {
public:
    Shared() : exception("shared") {}
};

struct Guard {
    int *ran;
    ~Guard() { *ran += 1; }
};

extern "C" int aliveExceptions() { return std::exception::alive; }

extern "C" void throwKind(int kind) {
    if (kind == 0) throw std::exception("plain");
    if (kind == 1) throw Failure();
    if (kind == 2) throw Shared();
    throw kind;
}

extern "C" void guarded(Callback call, int n, int *ran) {
    Guard guard{ran};
    call(n);
}

// The first letter of `what()`, 1 for another exception, 0 for none.
extern "C" int catches(Callback call, int n) {
    try {
        call(n);
    } catch (const std::exception &e) {
        return e.what()[0];
    } catch (...) {
        return 1;
    }
    return 0;
}

// Catches a copy.
extern "C" int catchesCopy(Callback call, int n) {
    try {
        call(n);
    } catch (std::exception e) {
        return e.what()[0];
    }
    return 0;
}
