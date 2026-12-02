/* e2e host of shared_init.xl: exits with what the library's `libReady` returns (7 when the
 * library's `@init` hook ran at load). With XL_NOLIBC it is built for Linux arm64 or arm32 without
 * a C library (any host, ld.lld): its own `_start` calls the library and exits through
 * exit_group, and the system's dynamic loader maps the library. */
int libReady(void);

#if defined(XL_NOLIBC) && defined(__aarch64__)
void _start(void) {
    register long x0 __asm__("x0") = libReady();
    register long x8 __asm__("x8") = 94; /* exit_group */
    __asm__ volatile("svc #0" : : "r"(x0), "r"(x8));
    for (;;) {
    }
}
#elif defined(XL_NOLIBC) && defined(__arm__)
void _start(void) {
    register long r0 __asm__("r0") = libReady();
    register long r7 __asm__("r7") = 248; /* exit_group */
    __asm__ volatile("svc #0" : : "r"(r0), "r"(r7));
    for (;;) {
    }
}
#elif defined(XL_NOLIBC) && defined(__x86_64__)
void _start(void) {
    register long rdi __asm__("rdi") = libReady();
    register long rax __asm__("rax") = 231; /* exit_group */
    __asm__ volatile("syscall" : : "r"(rdi), "r"(rax) : "rcx", "r11", "memory");
    for (;;) {
    }
}
#elif defined(XL_NOLIBC) && defined(__i386__)
void _start(void) {
    long code = libReady();
    __asm__ volatile("int $0x80" : : "a"(252), "b"(code)); /* exit_group */
    for (;;) {
    }
}
#else
int main(void) {
    return libReady();
}
#endif
