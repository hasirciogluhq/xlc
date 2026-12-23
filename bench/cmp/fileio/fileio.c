// cmp twin of fileio.xl.
#include "../../lib/bench/bench.h"
#include <fcntl.h>
#include <unistd.h>

enum {
    CHUNK = 65536,
    CHUNKS = 2048,
    SMALL_FILES = 2000,
    SMALL_SIZE = 1024,
    SMALL_WRITES = 100000,
    RECORD = 64,
    LINES = 2000000,
};

static const u64 FNV_START = 0xcbf29ce484222325u;

static u64 pattern(usize i) { return (u64)i * 0x9e3779b97f4a7c15u; }

static u64 fnv_words(u64 h, const u8 *p, usize len) {
    for (usize i = 0; i < len / 8; i++) {
        u64 w;
        memcpy(&w, p + i * 8, 8);
        h = (h ^ w) * 0x100000001b3u;
    }
    return h;
}

static int check(int result, const char *what) {
    if (result < 0) {
        perror(what);
        exit(1);
    }
    return result;
}

static int create_file(const char *path) {
    return check(open(path, O_WRONLY | O_CREAT | O_TRUNC | O_CLOEXEC, 0666), path);
}

static int open_file(const char *path) { return check(open(path, O_RDONLY | O_CLOEXEC), path); }

static u64 write_all(int fd, const u8 *p, usize len) {
    usize done = 0;
    while (done < len) {
        ssize_t w = write(fd, p + done, len - done);
        if (w <= 0) break;
        done += (usize)w;
    }
    return done;
}

static usize read_full(int fd, u8 *p, usize len) {
    usize got = 0;
    while (got < len) {
        ssize_t r = read(fd, p + got, len - got);
        if (r <= 0) break;
        got += (usize)r;
    }
    return got;
}

static u8 *chunk(usize first) {
    u8 *p = alloc(CHUNK);
    for (usize i = 0; i < CHUNK / 8; i++) {
        u64 w = pattern(first + i);
        memcpy(p + i * 8, &w, 8);
    }
    return p;
}

static u64 write_seq(const char *path, u8 *buf) {
    int fd = create_file(path);
    u64 total = 0;
    for (u64 k = 0; k < CHUNKS; k++) {
        memcpy(buf, &k, 8);
        total += write_all(fd, buf, CHUNK);
    }
    close(fd);
    return total;
}

static void write_seq_case(void) {
    const char *path = "seq-w.tmp";
    u8 *buf = chunk(0);
    Mark t0 = mark_now();
    u64 total = write_seq(path, buf);
    report("write-seq", t0, total + fnv_words(FNV_START, buf, CHUNK));
    check(unlink(path), path);
    free(buf);
}

static void read_seq_case(void) {
    const char *path = "seq-r.tmp";
    u8 *buf = chunk(0);
    write_seq(path, buf);
    Mark t0 = mark_now();
    int fd = open_file(path);
    u64 h = FNV_START;
    u64 total = 0;
    for (;;) {
        usize n = read_full(fd, buf, CHUNK);
        if (n == 0) break;
        h = fnv_words(h, buf, n);
        total += n;
    }
    close(fd);
    report("read-seq", t0, h + total);
    check(unlink(path), path);
    free(buf);
}

static void small_files_case(void) {
    u8 *buf = chunk(7);
    char path[32];
    Mark t0 = mark_now();
    u64 total = 0;
    for (int i = 0; i < SMALL_FILES; i++) {
        snprintf(path, sizeof path, "small-%d.tmp", i);
        int fd = create_file(path);
        buf[0] = (u8)i;
        total += write_all(fd, buf, SMALL_SIZE);
        close(fd);
    }
    u64 removed = 0;
    for (int i = 0; i < SMALL_FILES; i++) {
        snprintf(path, sizeof path, "small-%d.tmp", i);
        if (unlink(path) == 0) removed++;
    }
    report("small-files", t0, total * 1000 + removed);
    free(buf);
}

static void small_writes_case(void) {
    const char *path = "writes.tmp";
    u8 *buf = chunk(11);
    Mark t0 = mark_now();
    int fd = create_file(path);
    u64 total = 0;
    for (int i = 0; i < SMALL_WRITES; i++) {
        buf[0] = (u8)i;
        total += write_all(fd, buf, RECORD);
    }
    close(fd);
    report("small-writes", t0, total + fnv_words(FNV_START, buf, RECORD));
    check(unlink(path), path);
    free(buf);
}

static void lines_case(void) {
    const char *path = "lines.tmp";
    Rng r = rng(9);
    u64 *nums = alloc(LINES * sizeof *nums);
    for (usize i = 0; i < LINES; i++) nums[i] = rng_next(&r) % 1000000000000u;
    u8 *buf = alloc(CHUNK);
    Mark t0 = mark_now();
    int fd = create_file(path);
    u64 written = 0;
    usize used = 0;
    u8 digits[24];
    for (usize i = 0; i < LINES; i++) {
        if (used + 24 > CHUNK) {
            written += write_all(fd, buf, used);
            used = 0;
        }
        u64 v = nums[i];
        usize d = 0;
        do {
            digits[d++] = (u8)('0' + v % 10);
            v /= 10;
        } while (v != 0);
        while (d > 0) buf[used++] = digits[--d];
        buf[used++] = '\n';
    }
    written += write_all(fd, buf, used);
    close(fd);

    u64 sum = 0;
    u64 count = 0;
    u64 cur = 0;
    fd = open_file(path);
    for (;;) {
        ssize_t n = read(fd, buf, CHUNK);
        if (n <= 0) break;
        for (ssize_t i = 0; i < n; i++) {
            u8 c = buf[i];
            if (c == '\n') {
                sum += cur;
                count++;
                cur = 0;
            } else {
                cur = cur * 10 + (u64)(c - '0');
            }
        }
    }
    close(fd);
    report("lines", t0, sum + count + written);
    check(unlink(path), path);
    free(buf);
    free(nums);
}

int main(int argc, char **argv) {
    u64 sel = selected(argc, argv);
    if (want(sel, 1)) write_seq_case();
    if (want(sel, 2)) read_seq_case();
    if (want(sel, 3)) small_files_case();
    if (want(sel, 4)) small_writes_case();
    if (want(sel, 5)) lines_case();
    return 0;
}
