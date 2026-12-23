// cmp twin of search.xl.
#include "../../lib/bench/bench.h"
#include <span>
#include <vector>

namespace {

constexpr usize N = 1048576;
constexpr usize LOOKUPS = 2000000;
constexpr unsigned TABLE_BITS = 21;

usize lower_bound(std::span<const u64> a, u64 x) {
    usize lo = 0;
    usize hi = a.size();
    while (lo < hi) {
        usize mid = lo + (hi - lo) / 2;
        if (a[mid] < x) {
            lo = mid + 1;
        } else {
            hi = mid;
        }
    }
    return lo;
}

void binary_search() {
    std::vector<u64> v(N);
    for (usize i = 0; i < N; i++) v[i] = u64{i} * 3;
    Rng r = rng(7);
    Mark t0 = mark_now();
    u64 sum = 0;
    for (usize i = 0; i < LOOKUPS; i++) sum += lower_bound(v, rng_next(&r) % (u64{N} * 3));
    report("binary-search", t0, sum);
}

/// A table with linear probing; the key 0 marks an empty slot.
class Table {
public:
    Table() : keys(CAP), values(CAP) {}

    void insert(u64 key, u64 value) {
        usize s = slot_of(key);
        while (keys[s] != 0 && keys[s] != key) s = (s + 1) & MASK;
        keys[s] = key;
        values[s] = value;
    }

    const u64 *find(u64 key) const {
        for (usize s = slot_of(key); keys[s] != 0; s = (s + 1) & MASK) {
            if (keys[s] == key) return &values[s];
        }
        return nullptr;
    }

private:
    static constexpr usize CAP = usize{1} << TABLE_BITS;
    static constexpr usize MASK = CAP - 1;

    static usize slot_of(u64 key) { return (key * 0x9e3779b97f4a7c15) >> (64 - TABLE_BITS); }

    std::vector<u64> keys;
    std::vector<u64> values;
};

void open_addressing() {
    Table table;
    Mark t0 = mark_now();
    Rng r = rng(11);
    for (usize i = 0; i < N; i++) table.insert(rng_next(&r) | 1, i);
    u64 sum = 0;
    u64 found = 0;
    Rng hit = rng(11);
    Rng miss = rng(12);
    for (usize i = 0; i < LOOKUPS; i++) {
        u64 key = rng_next(i % 2 == 0 ? &hit : &miss) | 1;
        if (const u64 *value = table.find(key)) {
            sum += *value;
            found++;
        }
    }
    report("open-addressing", t0, sum * 31 + found);
}

} // namespace

int main(int argc, char **argv) {
    u64 sel = selected(argc, argv);
    if (want(sel, 1)) binary_search();
    if (want(sel, 2)) open_addressing();
}
