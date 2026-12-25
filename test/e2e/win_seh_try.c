// The C peer of win_seh_try.xl, built with clang-cl or cl.exe.
typedef void (*Callback)(int);
extern unsigned long __cdecl _exception_code(void);
__declspec(dllimport) void __stdcall RaiseException(unsigned long, unsigned long, unsigned long, const void *);

void finallyCall(Callback call, int n, int *ran) {
    __try {
        call(n);
    } __finally {
        *ran += 1;
    }
}

unsigned long exceptCall(Callback call, int n) {
    // The filter reads the code: Wine does not hand it to the `__except` block.
    volatile unsigned long code = 0;
    __try {
        call(n);
    } __except (code = _exception_code(), 1) {
    }
    return code;
}

void raiseCode(unsigned long code) {
    RaiseException(code, 0, 0, 0);
}
