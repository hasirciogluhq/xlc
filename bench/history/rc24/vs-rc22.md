# rc24 against rc22

rc24 against rc22: run time -9.3%, build time -7.4% (geometric means); 35 cases faster, 6 slower by more than 5%.

- rc22: release 1.0.0-rc.22, the record bench/history/rc22
- rc24: release 1.0.0-rc.24, measured now
- release builds: xlc -O3, rustc -C opt-level=3, go build (it has no levels), C and C++ -O3; Python has no build; the compilers are release builds. Each case alone in its process, median; the settings are in meta.json (docs/bench.md)
- Measured at different times. The Rust twins do not change between the runs: a large `rs drift`
  means the machine did, and the change of that case says little.

## Faster by more than 5%

- cmp/hashmap/lookup-miss: -63.2%
- cmp/hashmap/insert: -59.7%
- cmp/hashmap/remove: -58.1%
- cmp/hashmap/lookup-hit: -53.4%
- cmp/hashmap/string-keys: -47.5%
- cmp/vec/pop-all: -42.1%
- cmp/hashmap/iterate: -26.0%
- cmp/sort10/std-sort: -19.7%
- cmp/fileio/small-files: -15.4%
- cmp/sort10/comb: -15.3%
- cmp/vec/struct-vec: -13.0%
- cmp/primes/gcd: -11.2%
- cmp/sort10/radix: -11.2%
- cmp/graph/dijkstra: -9.4%
- cmp/graph/bfs-grid: -8.5%

## Slower by more than 5%

- cmp/vec/index-sum: +185.8%
- cmp/fileio/write-seq: +34.9%
- cmp/vec/reverse: +34.1%
- cmp/fileio/lines: +30.3%
- cmp/sort10/bubble: +15.5%
- cmp/dp/knapsack: +6.7%

## Case time (ms, median)

| case | rc22 | rc24 | change | rc22 / rs | rc24 / rs | rs drift |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| cmp/dp/lcs | 49.2 | 50.7 | +3.1% | 1.18x | 1.17x | +4.0% |
| cmp/dp/levenshtein | 25.1 | 25.6 | +1.9% | 1.89x | 1.90x | +1.7% |
| cmp/dp/knapsack | 9.40 | 10.0 | +6.7% | 1.15x | 1.18x | +3.9% |
| cmp/fileio/write-seq | 33.1 | 44.7 | +34.9% | 0.95x | 0.92x | +38.7% |
| cmp/fileio/read-seq | 27.1 | 25.3 | -6.7% | 1.00x | 1.02x | -8.4% |
| cmp/fileio/small-files | 193.6 | 163.8 | -15.4% | 1.03x | 1.02x | -14.1% |
| cmp/fileio/small-writes | 153.0 | 146.2 | -4.5% | 1.00x | 0.99x | -3.2% |
| cmp/fileio/lines | 48.9 | 63.7 | +30.3% | 0.82x | 0.91x | +18.1% |
| cmp/graph/bfs-grid | 17.0 | 15.6 | -8.5% | 1.14x | 1.14x | -8.0% |
| cmp/graph/dijkstra | 20.6 | 18.7 | -9.4% | 1.14x | 1.15x | -10.6% |
| cmp/graph/union-find | 23.0 | 21.1 | -8.5% | 1.18x | 1.13x | -3.9% |
| cmp/hash/fnv1a | 36.1 | 34.0 | -5.7% | 1.01x | 1.02x | -6.6% |
| cmp/hash/crc32 | 67.2 | 62.6 | -6.9% | 0.88x | 0.88x | -6.8% |
| cmp/hash/adler32 | 89.6 | 83.3 | -7.1% | 1.24x | 1.24x | -7.2% |
| cmp/hash/djb2 | 27.1 | 25.1 | -7.0% | 1.01x | 1.00x | -6.9% |
| cmp/hash/xxh64-words | 16.2 | 14.9 | -7.7% | 1.01x | 1.01x | -7.4% |
| cmp/hash/splitmix64 | 22.7 | 22.1 | -2.6% | 1.46x | 1.47x | -3.9% |
| cmp/hashmap/insert | 136.8 | 55.1 | -59.7% | 2.98x | 1.08x | +11.2% |
| cmp/hashmap/lookup-hit | 334.8 | 156.2 | -53.4% | 5.60x | 2.62x | -0.2% |
| cmp/hashmap/lookup-miss | 207.6 | 76.3 | -63.2% | 9.53x | 3.71x | -5.6% |
| cmp/hashmap/remove | 87.2 | 36.6 | -58.1% | 5.13x | 2.39x | -10.1% |
| cmp/hashmap/iterate | 152.2 | 112.5 | -26.0% | 3.51x | 2.77x | -6.5% |
| cmp/hashmap/string-keys | 213.3 | 112.1 | -47.5% | 3.35x | 1.79x | -1.5% |
| cmp/memory/memcpy | 32.5 | 32.6 | +0.3% | 1.01x | 1.03x | -1.3% |
| cmp/memory/memset | 19.4 | 18.8 | -3.3% | 1.01x | 1.00x | -2.3% |
| cmp/memory/memmove | 31.9 | 31.2 | -2.0% | 0.99x | 1.00x | -3.2% |
| cmp/memory/alloc-small | 35.6 | 35.4 | -0.6% | 0.58x | 0.59x | -1.7% |
| cmp/memory/pointer-chase | 312.0 | 292.4 | -6.3% | 1.00x | 0.99x | -4.9% |
| cmp/memory/sum-rows | 18.9 | 19.2 | +1.8% | 1.17x | 1.15x | +3.8% |
| cmp/memory/sum-cols | 55.9 | 52.4 | -6.3% | 1.01x | 1.00x | -5.6% |
| cmp/numeric/matmul-f64 | 2.40 | 2.36 | -1.6% | 1.01x | 1.00x | -0.6% |
| cmp/numeric/matmul-u64 | 4.87 | 4.77 | -2.1% | 0.98x | 0.97x | -1.8% |
| cmp/numeric/mandelbrot | 42.7 | 40.9 | -4.2% | 1.29x | 1.31x | -5.9% |
| cmp/primes/sieve | 58.1 | 54.1 | -6.8% | 1.75x | 1.93x | -15.6% |
| cmp/primes/miller-rabin | 49.8 | 46.2 | -7.1% | 1.07x | 1.07x | -7.1% |
| cmp/primes/gcd | 185.7 | 164.9 | -11.2% | 1.01x | 1.01x | -11.3% |
| cmp/search/binary-search | 119.6 | 111.7 | -6.6% | 0.91x | 0.99x | -14.2% |
| cmp/search/open-addressing | 42.7 | 40.2 | -6.0% | 0.92x | 0.90x | -4.8% |
| cmp/sort10/bubble | 38.3 | 44.2 | +15.5% | 0.98x | 1.21x | -6.8% |
| cmp/sort10/selection | 52.5 | 48.4 | -7.8% | 1.34x | 1.33x | -7.5% |
| cmp/sort10/insertion | 6.98 | 6.67 | -4.4% | 0.85x | 0.85x | -4.2% |
| cmp/sort10/shell | 89.1 | 87.3 | -2.0% | 1.02x | 1.04x | -3.8% |
| cmp/sort10/comb | 87.9 | 74.4 | -15.3% | 1.14x | 1.03x | -6.4% |
| cmp/sort10/quick | 48.9 | 45.6 | -6.6% | 1.03x | 1.02x | -6.1% |
| cmp/sort10/merge | 68.9 | 63.1 | -8.5% | 1.02x | 1.00x | -6.6% |
| cmp/sort10/heap | 62.0 | 57.7 | -6.8% | 1.02x | 1.09x | -12.9% |
| cmp/sort10/radix | 4.79 | 4.26 | -11.2% | 1.21x | 1.11x | -3.3% |
| cmp/sort10/std-sort | 87.1 | 69.9 | -19.7% | 6.55x | 5.34x | -1.5% |
| cmp/strings/naive | 22.4 | 21.5 | -3.9% | 1.24x | 1.31x | -9.5% |
| cmp/strings/kmp | 28.6 | 27.2 | -5.2% | 0.84x | 0.84x | -6.1% |
| cmp/strings/rabin-karp | 13.5 | 12.5 | -7.9% | 1.01x | 1.00x | -7.7% |
| cmp/vec/push-grow | 58.4 | 56.7 | -2.9% | 2.94x | 3.31x | -13.9% |
| cmp/vec/push-reserved | 21.0 | 20.1 | -4.3% | 1.19x | 1.21x | -5.2% |
| cmp/vec/index-sum | 14.9 | 42.7 | +185.8% | 0.98x | 3.01x | -7.3% |
| cmp/vec/pop-all | 44.6 | 25.8 | -42.1% | 4.79x | 2.83x | -2.0% |
| cmp/vec/reverse | 36.0 | 48.3 | +34.1% | 1.86x | 2.55x | -2.3% |
| cmp/vec/clone | 205.7 | 196.1 | -4.7% | 8.72x | 8.63x | -3.7% |
| cmp/vec/struct-vec | 33.8 | 29.4 | -13.0% | 2.32x | 2.30x | -12.1% |
| cmp/vec/insert-front | 68.1 | 67.5 | -1.0% | 1.25x | 1.24x | -0.2% |
| cmp/vec/string-build | 110.2 | 104.2 | -5.5% | 3.45x | 3.43x | -4.9% |

## Build (median) and binary

| program | rc22 ms | rc24 ms | change | rc22 cpu ms | rc24 cpu ms | rc22 peak MiB | rc24 peak MiB | rc22 KiB | rc24 KiB | size |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| cmp/dp | 211.1 | 197.4 | -6.5% | 827.7 | 763.9 | 312 | 328 | 260 | 260 | -0.1% |
| cmp/fileio | 206.1 | 181.4 | -12.0% | 809.9 | 766.9 | 313 | 329 | 260 | 260 | -0.1% |
| cmp/graph | 221.5 | 271.7 | +22.7% | 842.5 | 806.8 | 315 | 333 | 261 | 260 | -0.1% |
| cmp/hash | 197.3 | 172.4 | -12.6% | 781.2 | 746.9 | 312 | 330 | 260 | 260 | -0.1% |
| cmp/hashmap | 212.1 | 258.3 | +21.7% | 794.9 | 742.6 | 315 | 332 | 261 | 261 | -0.1% |
| cmp/memory | 192.2 | 177.1 | -7.9% | 772.8 | 758.4 | 313 | 328 | 260 | 260 | -0.1% |
| cmp/numeric | 203.8 | 199.7 | -2.0% | 812.0 | 736.6 | 312 | 328 | 260 | 260 | -0.1% |
| cmp/primes | 197.2 | 173.8 | -11.9% | 766.0 | 754.0 | 311 | 327 | 260 | 260 | -0.1% |
| cmp/search | 226.0 | 174.5 | -22.8% | 859.9 | 754.1 | 311 | 327 | 260 | 260 | -0.1% |
| cmp/sort10 | 202.7 | 179.8 | -11.3% | 814.4 | 769.7 | 316 | 332 | 260 | 260 | -0.1% |
| cmp/strings | 233.8 | 178.2 | -23.8% | 887.0 | 752.8 | 311 | 328 | 260 | 260 | -0.1% |
| cmp/vec | 200.6 | 178.8 | -10.9% | 803.7 | 762.3 | 314 | 329 | 260 | 260 | -0.1% |
