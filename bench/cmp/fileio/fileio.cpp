// cmp twin of fileio.xl.
#include "../../lib/bench/bench.h"
#include <array>
#include <cerrno>
#include <cstring>
#include <fcntl.h>
#include <span>
#include <string>
#include <system_error>
#include <unistd.h>
#include <vector>

namespace {

constexpr usize CHUNK = 65536;
constexpr usize CHUNKS = 2048;
constexpr usize SMALL_FILES = 2000;
constexpr usize SMALL_SIZE = 1024;
constexpr usize SMALL_WRITES = 100000;
constexpr usize RECORD = 64;
constexpr usize LINES = 2000000;
constexpr u64 FNV_START = 0xcbf29ce484222325;

/// An unbuffered file, closed at the end of its scope.
class File {
public:
    static File create(const std::string &path) { return File(path, O_WRONLY | O_CREAT | O_TRUNC); }
    static File open(const std::string &path) { return File(path, O_RDONLY); }
    File(const File &) = delete;
    File &operator=(const File &) = delete;
    ~File() { ::close(fd); }

    u64 write_all(std::span<const u8> p) {
        usize done = 0;
        while (done < p.size()) {
            ssize_t w = ::write(fd, p.data() + done, p.size() - done);
            if (w <= 0) break;
            done += static_cast<usize>(w);
        }
        return done;
    }

    /// One read; 0 at the end of the file and on an error.
    usize read(std::span<u8> p) {
        ssize_t r = ::read(fd, p.data(), p.size());
        return r > 0 ? static_cast<usize>(r) : 0;
    }

    usize read_full(std::span<u8> p) {
        usize got = 0;
        while (got < p.size()) {
            usize r = read(p.subspan(got));
            if (r == 0) break;
            got += r;
        }
        return got;
    }

private:
    File(const std::string &path, int flags) : fd(::open(path.c_str(), flags | O_CLOEXEC, 0666)) {
        if (fd < 0) throw std::system_error(errno, std::generic_category(), path);
    }

    int fd;
};

void remove_file(const std::string &path) {
    if (::unlink(path.c_str()) != 0) throw std::system_error(errno, std::generic_category(), path);
}

u64 pattern(usize i) { return u64{i} * 0x9e3779b97f4a7c15; }

u64 fnv_words(u64 h, std::span<const u8> p) {
    for (usize i = 0; i < p.size() / 8; i++) {
        u64 w;
        std::memcpy(&w, &p[i * 8], sizeof w);
        h = (h ^ w) * 0x100000001b3;
    }
    return h;
}

std::vector<u8> chunk(usize first) {
    std::vector<u8> p(CHUNK);
    for (usize i = 0; i < CHUNK / 8; i++) {
        u64 w = pattern(first + i);
        std::memcpy(&p[i * 8], &w, sizeof w);
    }
    return p;
}

u64 write_seq(const std::string &path, std::span<u8> buf) {
    File f = File::create(path);
    u64 total = 0;
    for (u64 k = 0; k < CHUNKS; k++) {
        std::memcpy(buf.data(), &k, sizeof k);
        total += f.write_all(buf);
    }
    return total;
}

void write_seq_case() {
    const std::string path = "seq-w.tmp";
    auto buf = chunk(0);
    Mark t0 = mark_now();
    u64 total = write_seq(path, buf);
    report("write-seq", t0, total + fnv_words(FNV_START, buf));
    remove_file(path);
}

void read_seq_case() {
    const std::string path = "seq-r.tmp";
    auto buf = chunk(0);
    write_seq(path, buf);
    Mark t0 = mark_now();
    u64 h = FNV_START;
    u64 total = 0;
    {
        File f = File::open(path);
        while (usize n = f.read_full(buf)) {
            h = fnv_words(h, std::span(buf).first(n));
            total += n;
        }
    }
    report("read-seq", t0, h + total);
    remove_file(path);
}

void small_files_case() {
    auto buf = chunk(7);
    auto name = [](usize i) { return "small-" + std::to_string(i) + ".tmp"; };
    Mark t0 = mark_now();
    u64 total = 0;
    for (usize i = 0; i < SMALL_FILES; i++) {
        File f = File::create(name(i));
        buf[0] = static_cast<u8>(i);
        total += f.write_all(std::span(buf).first(SMALL_SIZE));
    }
    u64 removed = 0;
    for (usize i = 0; i < SMALL_FILES; i++) {
        if (::unlink(name(i).c_str()) == 0) removed++;
    }
    report("small-files", t0, total * 1000 + removed);
}

void small_writes_case() {
    const std::string path = "writes.tmp";
    auto buf = chunk(11);
    auto record = std::span(buf).first(RECORD);
    Mark t0 = mark_now();
    u64 total = 0;
    {
        File f = File::create(path);
        for (usize i = 0; i < SMALL_WRITES; i++) {
            record[0] = static_cast<u8>(i);
            total += f.write_all(record);
        }
    }
    report("small-writes", t0, total + fnv_words(FNV_START, record));
    remove_file(path);
}

u64 write_lines(const std::string &path, std::span<const u64> nums, std::span<u8> buf) {
    File f = File::create(path);
    u64 written = 0;
    usize used = 0;
    std::array<u8, 24> digits;
    for (u64 v : nums) {
        if (used + digits.size() > buf.size()) {
            written += f.write_all(buf.first(used));
            used = 0;
        }
        usize d = 0;
        do {
            digits[d++] = static_cast<u8>('0' + v % 10);
            v /= 10;
        } while (v != 0);
        while (d > 0) buf[used++] = digits[--d];
        buf[used++] = '\n';
    }
    return written + f.write_all(buf.first(used));
}

/// The sum of the numbers plus how many there are.
u64 read_lines(const std::string &path, std::span<u8> buf) {
    File f = File::open(path);
    u64 sum = 0;
    u64 count = 0;
    u64 cur = 0;
    while (usize n = f.read(buf)) {
        for (u8 c : buf.first(n)) {
            if (c == '\n') {
                sum += cur;
                count++;
                cur = 0;
            } else {
                cur = cur * 10 + static_cast<u64>(c - '0');
            }
        }
    }
    return sum + count;
}

void lines_case() {
    const std::string path = "lines.tmp";
    Rng r = rng(9);
    std::vector<u64> nums(LINES);
    for (u64 &n : nums) n = rng_next(&r) % 1000000000000;
    std::vector<u8> buf(CHUNK);
    Mark t0 = mark_now();
    u64 written = write_lines(path, nums, buf);
    u64 sum = read_lines(path, buf);
    report("lines", t0, sum + written);
    remove_file(path);
}

} // namespace

int main(int argc, char **argv) {
    u64 sel = selected(argc, argv);
    if (want(sel, 1)) write_seq_case();
    if (want(sel, 2)) read_seq_case();
    if (want(sel, 3)) small_files_case();
    if (want(sel, 4)) small_writes_case();
    if (want(sel, 5)) lines_case();
}
