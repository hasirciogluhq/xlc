/* The C side of win_ucrt.xl. No header of the runtime is needed: what it calls is declared here. */
typedef __SIZE_TYPE__ size_t;
__declspec(dllimport) int puts(const char *);
__declspec(dllimport) void *malloc(size_t);
__declspec(dllimport) void free(void *);
__declspec(dllimport) void qsort(void *, size_t, size_t, int(__cdecl *)(const void *, const void *));
__declspec(dllimport) double strtod(const char *, char **);
__declspec(dllimport) char *getenv(const char *);
__declspec(dllimport) unsigned long __stdcall GetCurrentProcessId(void);
unsigned long __stdcall GetCurrentThreadId(void);
int atexit(void(__cdecl *)(void));
void *memcpy(void *, const void *, size_t);

static int started;
static void __cdecl setUp(void) { started = 7; }
#pragma section(".CRT$XCU", read)
__declspec(allocate(".CRT$XCU")) void(__cdecl *const setUpEntry)(void) = setUp;
#ifdef _M_IX86
#pragma comment(linker, "/include:_setUpEntry")
#else
#pragma comment(linker, "/include:setUpEntry")
#endif
#pragma comment(linker, "/defaultlib:msvcrt")

static void __cdecl atEnd(void) { puts("end"); }
static int __cdecl byValue(const void *a, const void *b) { return *(const int *)a - *(const int *)b; }

/* 42, or the number of the check that failed. */
int cWork(double x) {
    int v[4] = {4, 1, 3, 2};
    volatile char big[9000]; /* reached page by page, with __chkstk */
    char *copy;
    unsigned i;
    if (started != 7) return 1;
    qsort(v, 4, sizeof v[0], byValue);
    if (v[0] != 1 || v[3] != 4) return 2;
    if (strtod("1.5", 0) != x) return 3;
    copy = malloc(sizeof big);
    if (!copy) return 4;
    for (i = 0; i < sizeof big; i++) big[i] = (char)(i % 100);
    memcpy(copy, (char *)big, sizeof big);
    if (copy[8999] != 99) return 5;
    free(copy);
    if (!getenv("PATH") || GetCurrentProcessId() == 0 || GetCurrentThreadId() == 0) return 6;
    if (atexit(atEnd) != 0) return 7;
    puts("work");
    return 42;
}
