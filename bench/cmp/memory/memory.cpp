// cmp twin of memory.xl.
#include "../../lib/bench/bench.h"
#include <algorithm>
#include <memory>
#include <numeric>
#include <span>
#include <utility>
#include <vector>

namespace {

constexpr usize WORDS = 8388608;
constexpr usize BYTES = 67108864;
constexpr usize COPY_ROUNDS = 20;
constexpr usize FILL_ROUNDS = 20;
constexpr usize MOVE_ROUNDS = 20;
constexpr usize NODES = 1000000;
constexpr usize NODE_ROUNDS = 4;
constexpr usize CHASE_N = 16777216;
constexpr usize CHASE_STEPS = 4000000;
constexpr usize SIDE = 4096;
constexpr usize ROW_ROUNDS = 16;
constexpr usize COL_ROUNDS = 1;

struct Node {
    u64 a, b, c, d;
};

u64 pattern(usize i) { return u64{i} * 0x9e3779b97f4a7c15; }

std::vector<u8> bytes(usize n) {
    std::vector<u8> p(n);
    for (usize i = 0; i < n; i++) p[i] = static_cast<u8>(pattern(i) >> 56);
    return p;
}

u64 sample_bytes(std::span<const u8> p) {
    u64 sum = 0;
    for (usize i = 0; i < p.size(); i += 4099) sum = sum * 31 + p[i];
    return sum;
}

void copy_case() {
    std::vector<u64> src(WORDS);
    std::vector<u64> dst(WORDS);
    for (usize i = 0; i < WORDS; i++) {
        src[i] = pattern(i);
        dst[i] = i;
    }
    Mark t0 = mark_now();
    u64 sum = 0;
    for (usize r = 0; r < COPY_ROUNDS; r++) {
        src[r] += r;
        std::copy(src.begin(), src.end(), dst.begin());
        sum += dst[(r * 1000003) % WORDS];
    }
    sum += sample_bytes({reinterpret_cast<const u8 *>(dst.data()), dst.size() * sizeof(u64)});
    report("memcpy", t0, sum);
}

void fill_case() {
    auto buf = bytes(BYTES);
    Mark t0 = mark_now();
    u64 sum = 0;
    for (usize r = 0; r < FILL_ROUNDS; r++) {
        std::fill(buf.begin(), buf.end(), static_cast<u8>(r * 37 + 1));
        sum += sample_bytes(buf);
    }
    report("memset", t0, sum);
}

void move_case() {
    auto buf = bytes(BYTES);
    Mark t0 = mark_now();
    u64 sum = 0;
    for (usize r = 0; r < MOVE_ROUNDS; r++) {
        auto off = static_cast<std::ptrdiff_t>(1 + r % 7);
        if (r % 2 == 0) {
            std::copy(buf.begin() + off, buf.end(), buf.begin());
        } else {
            std::copy_backward(buf.begin(), buf.end() - off, buf.end());
        }
        sum += buf[(r * 1000003) % BYTES];
    }
    sum += sample_bytes(buf);
    report("memmove", t0, sum);
}

void alloc_case() {
    std::vector<std::unique_ptr<Node>> ptrs;
    ptrs.reserve(NODES);
    Mark t0 = mark_now();
    u64 sum = 0;
    for (u64 r = 0; r < NODE_ROUNDS; r++) {
        for (u64 x = 0; x < NODES; x++) {
            ptrs.push_back(std::make_unique<Node>(Node{.a = x, .b = x * 3, .c = r, .d = x ^ r}));
        }
        for (const auto &p : ptrs) sum += p->a + p->b * p->c + p->d;
        ptrs.clear();
    }
    report("alloc-small", t0, sum);
}

void chase_case() {
    std::vector<u32> next(CHASE_N);
    std::iota(next.begin(), next.end(), 0u);
    Rng r = rng(5);
    for (usize i = CHASE_N - 1; i > 0; i--) std::swap(next[i], next[rng_next(&r) % i]);
    Mark t0 = mark_now();
    usize k = 0;
    u64 sum = 0;
    for (usize i = 0; i < CHASE_STEPS; i++) {
        k = next[k];
        sum += k;
    }
    report("pointer-chase", t0, sum);
}

std::vector<u32> matrix() {
    std::vector<u32> m(SIDE * SIDE);
    for (usize i = 0; i < m.size(); i++) m[i] = static_cast<u32>(i * 2654435761);
    return m;
}

void row_case() {
    const auto m = matrix();
    Mark t0 = mark_now();
    u64 sum = 0;
    for (usize round = 0; round < ROW_ROUNDS; round++) {
        for (usize r = 0; r < SIDE; r++) {
            u64 s = 0;
            for (usize c = 0; c < SIDE; c++) s += m[r * SIDE + c];
            sum = sum * 31 + s;
        }
    }
    report("sum-rows", t0, sum);
}

void col_case() {
    const auto m = matrix();
    Mark t0 = mark_now();
    u64 sum = 0;
    for (usize round = 0; round < COL_ROUNDS; round++) {
        for (usize c = 0; c < SIDE; c++) {
            u64 s = 0;
            for (usize r = 0; r < SIDE; r++) s += m[r * SIDE + c];
            sum = sum * 31 + s;
        }
    }
    report("sum-cols", t0, sum);
}

} // namespace

int main(int argc, char **argv) {
    u64 sel = selected(argc, argv);
    if (want(sel, 1)) copy_case();
    if (want(sel, 2)) fill_case();
    if (want(sel, 3)) move_case();
    if (want(sel, 4)) alloc_case();
    if (want(sel, 5)) chase_case();
    if (want(sel, 6)) row_case();
    if (want(sel, 7)) col_case();
}
