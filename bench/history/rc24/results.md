# bench compare

12 programs, 60 cases. Every checksum agrees.

## Summary: xl / other language (geometric means; under 1.00x xl is faster or smaller)

| xl against | case time | cases slower >5% | worst case | build time | compiler peak | binary |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| rs | 1.36x | 33/60 | cmp/vec/clone 8.63x | 0.99x | 2.89x | 0.54x |
| go | 1.01x | 23/60 | cmp/vec/clone 6.75x | 1.74x | 5.08x | 0.11x |
| c | 1.41x | 38/60 | cmp/vec/clone 8.45x | 1.11x | 4.26x | 7.85x |
| cpp | 1.22x | 32/60 | cmp/vec/clone 8.41x | 0.68x | 2.88x | 7.59x |
| py | 0.06x | 1/60 | cmp/vec/reverse 1.75x | - | - | - |

## Summary: worst cases, xl against the fastest other language (ms)

| case | xl ms | fastest other | its ms | xl / it |
| --- | ---: | ---: | ---: | ---: |
| cmp/vec/clone | 196.1 | rs | 22.7 | 8.63x |
| cmp/sort10/selection | 48.4 | cpp | 7.44 | 6.51x |
| cmp/sort10/std-sort | 69.9 | rs | 13.1 | 5.34x |
| cmp/hashmap/lookup-hit | 156.2 | c | 29.4 | 5.30x |
| cmp/vec/push-grow | 56.7 | c | 13.9 | 4.08x |

## Case time (ms, measured in the program, median)

| case | xl | rs | go | c | cpp | py |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| cmp/dp/lcs | 50.7 | 43.2 | 46.1 | 42.8 | 44.0 | 1108.9 |
| cmp/dp/levenshtein | 25.6 | 13.5 | 27.9 | 13.6 | 13.6 | 1181.2 |
| cmp/dp/knapsack | 10.0 | 8.51 | 11.8 | 4.17 | 4.19 | 549.6 |
| cmp/fileio/write-seq | 44.7 | 48.5 | 44.3 | 67.7 | 42.8 | 47.0 |
| cmp/fileio/read-seq | 25.3 | 24.8 | 26.2 | 24.7 | 25.2 | 1251.5 |
| cmp/fileio/small-files | 163.8 | 161.1 | 166.2 | 181.9 | 178.2 | 187.9 |
| cmp/fileio/small-writes | 146.2 | 148.1 | 152.9 | 147.3 | 147.0 | 173.1 |
| cmp/fileio/lines | 63.7 | 70.0 | 53.6 | 63.3 | 82.8 | 2993.1 |
| cmp/graph/bfs-grid | 15.6 | 13.7 | 14.7 | 13.6 | 13.0 | 431.9 |
| cmp/graph/dijkstra | 18.7 | 16.2 | 29.1 | 16.3 | 16.2 | 631.6 |
| cmp/graph/union-find | 21.1 | 18.7 | 23.5 | 18.7 | 19.2 | 1688.1 |
| cmp/hash/fnv1a | 34.0 | 33.3 | 33.5 | 33.5 | 33.3 | 2105.9 |
| cmp/hash/crc32 | 62.6 | 70.8 | 75.2 | 70.8 | 70.9 | 2277.1 |
| cmp/hash/adler32 | 83.3 | 67.2 | 83.4 | 70.5 | 73.3 | 1154.2 |
| cmp/hash/djb2 | 25.1 | 25.0 | 25.0 | 24.9 | 25.0 | 1752.4 |
| cmp/hash/xxh64-words | 14.9 | 14.8 | 14.9 | 15.0 | 15.0 | 7167.0 |
| cmp/hash/splitmix64 | 22.1 | 15.0 | 25.7 | 14.7 | 14.4 | 10188.0 |
| cmp/hashmap/insert | 55.1 | 51.1 | 53.0 | 32.3 | 121.6 | 78.4 |
| cmp/hashmap/lookup-hit | 156.2 | 59.6 | 73.5 | 29.4 | 57.1 | 342.2 |
| cmp/hashmap/lookup-miss | 76.3 | 20.6 | 54.6 | 32.0 | 69.2 | 355.8 |
| cmp/hashmap/remove | 36.6 | 15.3 | 26.5 | 12.6 | 46.4 | 39.2 |
| cmp/hashmap/iterate | 112.5 | 40.6 | 134.3 | 88.0 | 363.3 | 1170.5 |
| cmp/hashmap/string-keys | 112.1 | 62.7 | 47.9 | 45.6 | 57.1 | 165.4 |
| cmp/memory/memcpy | 32.6 | 31.7 | 32.4 | 32.0 | 31.5 | 34.8 |
| cmp/memory/memset | 18.8 | 18.9 | 334.4 | 28.3 | 22.0 | 119.4 |
| cmp/memory/memmove | 31.2 | 31.2 | 30.8 | 30.7 | 30.6 | 33.3 |
| cmp/memory/alloc-small | 35.4 | 60.5 | 33.5 | 50.5 | 58.7 | 1106.5 |
| cmp/memory/pointer-chase | 292.4 | 296.3 | 305.9 | 290.7 | 294.8 | 385.2 |
| cmp/memory/sum-rows | 19.2 | 16.8 | 83.7 | 16.7 | 15.8 | 10351.3 |
| cmp/memory/sum-cols | 52.4 | 52.3 | 54.8 | 53.5 | 54.3 | 1240.9 |
| cmp/numeric/matmul-f64 | 2.36 | 2.37 | 6.94 | 2.22 | 2.28 | 488.5 |
| cmp/numeric/matmul-u64 | 4.77 | 4.91 | 7.68 | 4.35 | 5.66 | 651.9 |
| cmp/numeric/mandelbrot | 40.9 | 31.2 | 31.0 | 30.9 | 31.1 | 766.2 |
| cmp/primes/sieve | 54.1 | 28.0 | 40.6 | 25.9 | 29.7 | 900.4 |
| cmp/primes/miller-rabin | 46.2 | 43.4 | 45.9 | 43.4 | 43.3 | 1190.2 |
| cmp/primes/gcd | 164.9 | 163.2 | 166.3 | 163.0 | 163.9 | 2509.2 |
| cmp/search/binary-search | 111.7 | 112.7 | 263.0 | 100.7 | 99.4 | 3068.0 |
| cmp/search/open-addressing | 40.2 | 44.4 | 44.7 | 45.5 | 40.3 | 1913.8 |
| cmp/sort10/bubble | 44.2 | 36.5 | 41.7 | 35.9 | 36.1 | 1607.6 |
| cmp/sort10/selection | 48.4 | 36.3 | 25.7 | 7.55 | 7.44 | 684.3 |
| cmp/sort10/insertion | 6.67 | 7.83 | 6.35 | 7.38 | 6.49 | 740.8 |
| cmp/sort10/shell | 87.3 | 84.0 | 88.0 | 75.6 | 76.1 | 2864.1 |
| cmp/sort10/comb | 74.4 | 72.3 | 73.3 | 63.5 | 63.2 | 3017.4 |
| cmp/sort10/quick | 45.6 | 44.7 | 45.8 | 44.9 | 46.9 | 771.0 |
| cmp/sort10/merge | 63.1 | 62.9 | 65.3 | 44.4 | 46.0 | 1258.1 |
| cmp/sort10/heap | 57.7 | 52.9 | 75.1 | 44.4 | 45.2 | 2022.4 |
| cmp/sort10/radix | 4.26 | 3.82 | 4.15 | 3.81 | 3.79 | 713.0 |
| cmp/sort10/std-sort | 69.9 | 13.1 | 55.7 | 71.6 | 17.4 | 220.8 |
| cmp/strings/naive | 21.5 | 16.4 | 20.5 | 18.7 | 17.1 | 419.0 |
| cmp/strings/kmp | 27.2 | 32.2 | 22.6 | 33.1 | 27.2 | 336.3 |
| cmp/strings/rabin-karp | 12.5 | 12.4 | 12.5 | 12.5 | 12.5 | 1244.3 |
| cmp/vec/push-grow | 56.7 | 17.1 | 52.2 | 13.9 | 49.1 | 368.3 |
| cmp/vec/push-reserved | 20.1 | 16.7 | 15.2 | 13.8 | 29.7 | 349.6 |
| cmp/vec/index-sum | 42.7 | 14.2 | 31.3 | 14.1 | 14.3 | 4374.1 |
| cmp/vec/pop-all | 25.8 | 9.13 | 14.3 | 9.02 | 9.12 | 1405.4 |
| cmp/vec/reverse | 48.3 | 18.9 | 21.4 | 21.3 | 19.6 | 27.6 |
| cmp/vec/clone | 196.1 | 22.7 | 29.0 | 23.2 | 23.3 | 308.2 |
| cmp/vec/struct-vec | 29.4 | 12.8 | 27.3 | 7.80 | 21.9 | 1613.9 |
| cmp/vec/insert-front | 67.5 | 54.5 | 51.4 | 54.4 | 54.6 | 132.6 |
| cmp/vec/string-build | 104.2 | 30.3 | 69.7 | 28.4 | 125.6 | 1168.6 |

## Case time ratios (xl / other language) and checksums

| case | xl / rs | xl / go | xl / c | xl / cpp | xl / py | checksum |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| cmp/dp/lcs | 1.17x | 1.10x | 1.18x | 1.15x | 0.05x | same |
| cmp/dp/levenshtein | 1.90x | 0.92x | 1.87x | 1.88x | 0.02x | same |
| cmp/dp/knapsack | 1.18x | 0.85x | 2.40x | 2.39x | 0.02x | same |
| cmp/fileio/write-seq | 0.92x | 1.01x | 0.66x | 1.04x | 0.95x | same |
| cmp/fileio/read-seq | 1.02x | 0.97x | 1.03x | 1.00x | 0.02x | same |
| cmp/fileio/small-files | 1.02x | 0.99x | 0.90x | 0.92x | 0.87x | same |
| cmp/fileio/small-writes | 0.99x | 0.96x | 0.99x | 0.99x | 0.84x | same |
| cmp/fileio/lines | 0.91x | 1.19x | 1.01x | 0.77x | 0.02x | same |
| cmp/graph/bfs-grid | 1.14x | 1.06x | 1.15x | 1.20x | 0.04x | same |
| cmp/graph/dijkstra | 1.15x | 0.64x | 1.14x | 1.15x | 0.03x | same |
| cmp/graph/union-find | 1.13x | 0.89x | 1.12x | 1.10x | 0.01x | same |
| cmp/hash/fnv1a | 1.02x | 1.02x | 1.02x | 1.02x | 0.02x | same |
| cmp/hash/crc32 | 0.88x | 0.83x | 0.88x | 0.88x | 0.03x | same |
| cmp/hash/adler32 | 1.24x | 1.00x | 1.18x | 1.14x | 0.07x | same |
| cmp/hash/djb2 | 1.00x | 1.00x | 1.01x | 1.01x | 0.01x | same |
| cmp/hash/xxh64-words | 1.01x | 1.00x | 0.99x | 1.00x | 0.00x | same |
| cmp/hash/splitmix64 | 1.47x | 0.86x | 1.50x | 1.54x | 0.00x | same |
| cmp/hashmap/insert | 1.08x | 1.04x | 1.71x | 0.45x | 0.70x | same |
| cmp/hashmap/lookup-hit | 2.62x | 2.12x | 5.30x | 2.74x | 0.46x | same |
| cmp/hashmap/lookup-miss | 3.71x | 1.40x | 2.38x | 1.10x | 0.21x | same |
| cmp/hashmap/remove | 2.39x | 1.38x | 2.90x | 0.79x | 0.93x | same |
| cmp/hashmap/iterate | 2.77x | 0.84x | 1.28x | 0.31x | 0.10x | same |
| cmp/hashmap/string-keys | 1.79x | 2.34x | 2.46x | 1.96x | 0.68x | same |
| cmp/memory/memcpy | 1.03x | 1.01x | 1.02x | 1.03x | 0.94x | same |
| cmp/memory/memset | 1.00x | 0.06x | 0.67x | 0.85x | 0.16x | same |
| cmp/memory/memmove | 1.00x | 1.02x | 1.02x | 1.02x | 0.94x | same |
| cmp/memory/alloc-small | 0.59x | 1.06x | 0.70x | 0.60x | 0.03x | same |
| cmp/memory/pointer-chase | 0.99x | 0.96x | 1.01x | 0.99x | 0.76x | same |
| cmp/memory/sum-rows | 1.15x | 0.23x | 1.15x | 1.22x | 0.00x | same |
| cmp/memory/sum-cols | 1.00x | 0.96x | 0.98x | 0.96x | 0.04x | same |
| cmp/numeric/matmul-f64 | 1.00x | 0.34x | 1.07x | 1.04x | 0.00x | same |
| cmp/numeric/matmul-u64 | 0.97x | 0.62x | 1.10x | 0.84x | 0.01x | same |
| cmp/numeric/mandelbrot | 1.31x | 1.32x | 1.32x | 1.32x | 0.05x | same |
| cmp/primes/sieve | 1.93x | 1.33x | 2.09x | 1.82x | 0.06x | same |
| cmp/primes/miller-rabin | 1.07x | 1.01x | 1.07x | 1.07x | 0.04x | same |
| cmp/primes/gcd | 1.01x | 0.99x | 1.01x | 1.01x | 0.07x | same |
| cmp/search/binary-search | 0.99x | 0.42x | 1.11x | 1.12x | 0.04x | same |
| cmp/search/open-addressing | 0.90x | 0.90x | 0.88x | 1.00x | 0.02x | same |
| cmp/sort10/bubble | 1.21x | 1.06x | 1.23x | 1.22x | 0.03x | same |
| cmp/sort10/selection | 1.33x | 1.88x | 6.41x | 6.51x | 0.07x | same |
| cmp/sort10/insertion | 0.85x | 1.05x | 0.90x | 1.03x | 0.01x | same |
| cmp/sort10/shell | 1.04x | 0.99x | 1.15x | 1.15x | 0.03x | same |
| cmp/sort10/comb | 1.03x | 1.02x | 1.17x | 1.18x | 0.02x | same |
| cmp/sort10/quick | 1.02x | 1.00x | 1.02x | 0.97x | 0.06x | same |
| cmp/sort10/merge | 1.00x | 0.97x | 1.42x | 1.37x | 0.05x | same |
| cmp/sort10/heap | 1.09x | 0.77x | 1.30x | 1.28x | 0.03x | same |
| cmp/sort10/radix | 1.11x | 1.03x | 1.12x | 1.12x | 0.01x | same |
| cmp/sort10/std-sort | 5.34x | 1.25x | 0.98x | 4.02x | 0.32x | same |
| cmp/strings/naive | 1.31x | 1.05x | 1.15x | 1.26x | 0.05x | same |
| cmp/strings/kmp | 0.84x | 1.20x | 0.82x | 1.00x | 0.08x | same |
| cmp/strings/rabin-karp | 1.00x | 1.00x | 1.00x | 1.00x | 0.01x | same |
| cmp/vec/push-grow | 3.31x | 1.09x | 4.08x | 1.16x | 0.15x | same |
| cmp/vec/push-reserved | 1.21x | 1.32x | 1.46x | 0.68x | 0.06x | same |
| cmp/vec/index-sum | 3.01x | 1.37x | 3.03x | 2.99x | 0.01x | same |
| cmp/vec/pop-all | 2.83x | 1.80x | 2.86x | 2.83x | 0.02x | same |
| cmp/vec/reverse | 2.55x | 2.26x | 2.27x | 2.47x | 1.75x | same |
| cmp/vec/clone | 8.63x | 6.75x | 8.45x | 8.41x | 0.64x | same |
| cmp/vec/struct-vec | 2.30x | 1.08x | 3.77x | 1.34x | 0.02x | same |
| cmp/vec/insert-front | 1.24x | 1.31x | 1.24x | 1.24x | 0.51x | same |
| cmp/vec/string-build | 3.43x | 1.49x | 3.67x | 0.83x | 0.09x | same |

## Build time (ms, median of the builds)

| program | xl | rs | go | c | cpp |
| --- | ---: | ---: | ---: | ---: | ---: |
| cmp/dp | 197.4 | 161.1 | 106.5 | 156.9 | 270.4 |
| cmp/fileio | 181.4 | 246.2 | 108.4 | 191.0 | 285.9 |
| cmp/graph | 271.7 | 197.5 | 122.5 | 179.4 | 293.1 |
| cmp/hash | 172.4 | 169.6 | 107.6 | 160.1 | 237.4 |
| cmp/hashmap | 258.3 | 247.6 | 164.7 | 221.0 | 377.9 |
| cmp/memory | 177.1 | 217.6 | 102.5 | 193.1 | 356.4 |
| cmp/numeric | 199.7 | 159.8 | 106.7 | 151.6 | 261.7 |
| cmp/primes | 173.8 | 154.7 | 106.7 | 159.1 | 230.5 |
| cmp/search | 174.5 | 151.4 | 104.0 | 150.2 | 212.6 |
| cmp/sort10 | 179.8 | 292.2 | 105.3 | 189.1 | 305.2 |
| cmp/strings | 178.2 | 171.2 | 102.2 | 156.1 | 260.0 |
| cmp/vec | 178.8 | 213.0 | 103.8 | 191.1 | 355.5 |

## Build CPU time (ms, the compiler's process, median)

| program | xl | rs | go | c | cpp |
| --- | ---: | ---: | ---: | ---: | ---: |
| cmp/dp | 763.9 | 200.0 | 134.2 | 173.2 | 294.2 |
| cmp/fileio | 766.9 | 248.2 | 135.0 | 193.1 | 306.9 |
| cmp/graph | 806.8 | 237.6 | 155.2 | 186.4 | 312.3 |
| cmp/hash | 746.9 | 209.0 | 128.2 | 182.3 | 262.6 |
| cmp/hashmap | 742.6 | 389.3 | 174.6 | 232.5 | 397.0 |
| cmp/memory | 758.4 | 259.0 | 128.3 | 210.5 | 376.0 |
| cmp/numeric | 736.6 | 198.3 | 133.8 | 165.9 | 279.0 |
| cmp/primes | 754.0 | 193.8 | 135.0 | 170.2 | 249.6 |
| cmp/search | 754.1 | 187.3 | 129.1 | 160.1 | 228.2 |
| cmp/sort10 | 769.7 | 333.6 | 131.7 | 203.3 | 330.4 |
| cmp/strings | 752.8 | 205.1 | 129.1 | 170.1 | 282.6 |
| cmp/vec | 762.3 | 250.4 | 129.9 | 203.7 | 373.9 |

## Compiler peak memory (MiB)

| program | xl | rs | go | c | cpp |
| --- | ---: | ---: | ---: | ---: | ---: |
| cmp/dp | 327.7 | 111.6 | 64.5 | 74.7 | 113.5 |
| cmp/fileio | 328.8 | 117.4 | 67.6 | 76.7 | 123.6 |
| cmp/graph | 332.6 | 114.9 | 66.1 | 76.2 | 109.3 |
| cmp/hash | 329.8 | 112.8 | 65.8 | 76.0 | 112.8 |
| cmp/hashmap | 331.7 | 128.2 | 64.4 | 83.7 | 127.2 |
| cmp/memory | 328.3 | 112.6 | 63.6 | 80.9 | 128.6 |
| cmp/numeric | 327.8 | 110.2 | 64.5 | 75.4 | 104.4 |
| cmp/primes | 327.2 | 109.5 | 64.8 | 75.4 | 99.8 |
| cmp/search | 327.3 | 111.5 | 64.2 | 73.6 | 102.1 |
| cmp/sort10 | 332.1 | 117.0 | 63.6 | 79.6 | 119.6 |
| cmp/strings | 327.6 | 111.5 | 64.6 | 74.9 | 106.5 |
| cmp/vec | 328.7 | 111.6 | 64.4 | 80.6 | 129.6 |

## Binary size (KiB)

| program | xl | rs | go | c | cpp |
| --- | ---: | ---: | ---: | ---: | ---: |
| cmp/dp | 260 | 481 | 2374 | 33 | 33 |
| cmp/fileio | 260 | 484 | 2407 | 33 | 35 |
| cmp/graph | 260 | 481 | 2374 | 33 | 34 |
| cmp/hash | 260 | 481 | 2374 | 33 | 33 |
| cmp/hashmap | 261 | 502 | 2390 | 33 | 37 |
| cmp/memory | 260 | 482 | 2374 | 33 | 34 |
| cmp/numeric | 260 | 481 | 2374 | 33 | 34 |
| cmp/primes | 260 | 481 | 2374 | 33 | 33 |
| cmp/search | 260 | 481 | 2374 | 33 | 33 |
| cmp/sort10 | 260 | 498 | 2408 | 33 | 34 |
| cmp/strings | 260 | 481 | 2374 | 33 | 34 |
| cmp/vec | 260 | 481 | 2390 | 33 | 35 |

## Stripped binary size (KiB)

| program | xl | rs | go | c | cpp |
| --- | ---: | ---: | ---: | ---: | ---: |
| cmp/dp | 242 | 352 | 2276 | 33 | 33 |
| cmp/fileio | 242 | 352 | 2309 | 33 | 35 |
| cmp/graph | 242 | 352 | 2276 | 33 | 34 |
| cmp/hash | 242 | 352 | 2276 | 33 | 33 |
| cmp/hashmap | 242 | 369 | 2293 | 33 | 34 |
| cmp/memory | 242 | 352 | 2276 | 33 | 34 |
| cmp/numeric | 242 | 352 | 2276 | 33 | 34 |
| cmp/primes | 242 | 352 | 2276 | 33 | 33 |
| cmp/search | 242 | 352 | 2276 | 33 | 33 |
| cmp/sort10 | 242 | 368 | 2309 | 33 | 33 |
| cmp/strings | 242 | 352 | 2276 | 33 | 34 |
| cmp/vec | 242 | 352 | 2293 | 33 | 34 |

## Machine code size (KiB)

| program | xl | rs | go | c | cpp |
| --- | ---: | ---: | ---: | ---: | ---: |
| cmp/dp | 212 | 220 | 630 | 2 | 2 |
| cmp/fileio | 212 | 226 | 636 | 4 | 5 |
| cmp/graph | 217 | 223 | 631 | 3 | 4 |
| cmp/hash | 213 | 221 | 630 | 4 | 5 |
| cmp/hashmap | 217 | 231 | 633 | 12 | 11 |
| cmp/memory | 212 | 228 | 631 | 10 | 10 |
| cmp/numeric | 210 | 221 | 630 | 2 | 3 |
| cmp/primes | 209 | 220 | 629 | 2 | 3 |
| cmp/search | 210 | 219 | 629 | 1 | 2 |
| cmp/sort10 | 217 | 229 | 638 | 8 | 6 |
| cmp/strings | 210 | 221 | 629 | 3 | 2 |
| cmp/vec | 215 | 227 | 634 | 9 | 12 |

## Data size (KiB)

| program | xl | rs | go | c | cpp |
| --- | ---: | ---: | ---: | ---: | ---: |
| cmp/dp | 16 | 32 | 350 | 16 | 16 |
| cmp/fileio | 16 | 32 | 350 | 16 | 16 |
| cmp/graph | 16 | 32 | 350 | 16 | 16 |
| cmp/hash | 16 | 32 | 350 | 16 | 16 |
| cmp/hashmap | 16 | 32 | 352 | 16 | 16 |
| cmp/memory | 16 | 32 | 351 | 16 | 16 |
| cmp/numeric | 16 | 32 | 350 | 16 | 16 |
| cmp/primes | 16 | 32 | 350 | 16 | 16 |
| cmp/search | 16 | 32 | 350 | 16 | 16 |
| cmp/sort10 | 16 | 32 | 351 | 16 | 16 |
| cmp/strings | 16 | 32 | 350 | 16 | 16 |
| cmp/vec | 16 | 32 | 351 | 16 | 16 |

## xlc stages (ms, one build with --time-passes), part 1 of 2

| program | load | sema | hir | mir | analysis | opt |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| cmp/dp | 26.6 | 6.00 | 69.7 | 4.70 | 6.40 | 59.4 |
| cmp/fileio | 26.3 | 5.70 | 66.2 | 3.10 | 4.90 | 46.9 |
| cmp/graph | 57.0 | 8.20 | 105.6 | 4.10 | 6.50 | 58.1 |
| cmp/hash | 26.1 | 5.80 | 66.6 | 3.00 | 4.70 | 50.3 |
| cmp/hashmap | 42.4 | 6.90 | 83.9 | 4.90 | 6.80 | 72.1 |
| cmp/memory | 26.4 | 5.90 | 67.4 | 3.20 | 4.80 | 46.6 |
| cmp/numeric | 26.5 | 6.00 | 67.1 | 3.10 | 4.80 | 48.5 |
| cmp/primes | 26.3 | 6.20 | 68.6 | 3.20 | 4.80 | 47.7 |
| cmp/search | 26.6 | 6.00 | 67.4 | 3.40 | 5.10 | 46.9 |
| cmp/sort10 | 26.7 | 6.00 | 67.1 | 3.10 | 5.00 | 50.1 |
| cmp/strings | 27.1 | 6.20 | 67.1 | 3.10 | 5.00 | 50.9 |
| cmp/vec | 26.4 | 6.10 | 67.2 | 3.10 | 5.10 | 49.8 |

## xlc stages (ms, one build with --time-passes), part 2 of 2

| program | codegen | link | total |
| --- | ---: | ---: | ---: |
| cmp/dp | 10.8 | 1.60 | 185.2 |
| cmp/fileio | 10.5 | 1.90 | 165.5 |
| cmp/graph | 11.3 | 1.80 | 252.6 |
| cmp/hash | 10.6 | 1.80 | 169.0 |
| cmp/hashmap | 57.9 | 7.00 | 281.9 |
| cmp/memory | 11.0 | 2.00 | 167.2 |
| cmp/numeric | 12.0 | 1.80 | 169.8 |
| cmp/primes | 10.7 | 1.80 | 169.3 |
| cmp/search | 10.4 | 2.00 | 167.7 |
| cmp/sort10 | 10.9 | 1.80 | 170.7 |
| cmp/strings | 10.7 | 2.00 | 172.1 |
| cmp/vec | 11.1 | 1.90 | 170.6 |

## Case CPU time (ms, user + system, measured in the program)

| case | xl | rs | go | c | cpp | py |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| cmp/dp/lcs | 50.7 | 43.1 | 46.1 | 42.8 | 43.3 | 1105.8 |
| cmp/dp/levenshtein | 25.6 | 13.5 | 28.0 | 13.6 | 13.5 | 1178.0 |
| cmp/dp/knapsack | 10.0 | 8.52 | 11.8 | 4.17 | 4.19 | 549.3 |
| cmp/fileio/write-seq | 26.4 | 25.1 | 27.2 | 26.3 | 26.6 | 26.9 |
| cmp/fileio/read-seq | 25.3 | 24.8 | 26.2 | 24.7 | 25.2 | 1251.0 |
| cmp/fileio/small-files | 157.2 | 158.0 | 169.6 | 173.1 | 172.2 | 158.7 |
| cmp/fileio/small-writes | 146.0 | 147.7 | 153.6 | 145.7 | 146.6 | 172.1 |
| cmp/fileio/lines | 49.1 | 58.0 | 47.0 | 58.4 | 63.3 | 2955.7 |
| cmp/graph/bfs-grid | 15.6 | 13.7 | 14.7 | 13.6 | 13.0 | 431.9 |
| cmp/graph/dijkstra | 18.7 | 16.2 | 29.4 | 16.3 | 16.2 | 631.6 |
| cmp/graph/union-find | 21.1 | 18.7 | 23.6 | 18.7 | 19.2 | 1687.9 |
| cmp/hash/fnv1a | 34.0 | 33.3 | 33.5 | 33.5 | 33.3 | 2105.8 |
| cmp/hash/crc32 | 62.6 | 70.8 | 75.2 | 70.8 | 70.9 | 2277.1 |
| cmp/hash/adler32 | 83.3 | 67.2 | 83.4 | 70.5 | 73.3 | 1154.2 |
| cmp/hash/djb2 | 25.1 | 25.0 | 25.0 | 24.9 | 25.0 | 1752.3 |
| cmp/hash/xxh64-words | 14.9 | 14.8 | 14.9 | 15.0 | 15.0 | 7154.9 |
| cmp/hash/splitmix64 | 22.1 | 15.0 | 25.8 | 14.7 | 14.4 | 10159.2 |
| cmp/hashmap/insert | 53.5 | 49.8 | 52.9 | 31.7 | 119.9 | 78.4 |
| cmp/hashmap/lookup-hit | 155.5 | 59.6 | 73.6 | 29.5 | 56.5 | 329.4 |
| cmp/hashmap/lookup-miss | 76.3 | 20.6 | 54.7 | 32.0 | 69.2 | 355.8 |
| cmp/hashmap/remove | 36.6 | 15.3 | 26.6 | 12.6 | 46.4 | 39.3 |
| cmp/hashmap/iterate | 112.5 | 40.6 | 134.4 | 88.0 | 363.2 | 1170.5 |
| cmp/hashmap/string-keys | 112.1 | 62.7 | 74.7 | 45.6 | 57.1 | 165.4 |
| cmp/memory/memcpy | 32.6 | 31.7 | 32.5 | 32.0 | 31.5 | 34.8 |
| cmp/memory/memset | 18.8 | 18.9 | 334.6 | 28.3 | 22.0 | 119.4 |
| cmp/memory/memmove | 31.2 | 31.2 | 30.8 | 30.7 | 30.6 | 33.3 |
| cmp/memory/alloc-small | 35.4 | 60.5 | 74.7 | 50.5 | 58.8 | 1106.5 |
| cmp/memory/pointer-chase | 292.4 | 296.3 | 306.1 | 290.7 | 294.8 | 385.2 |
| cmp/memory/sum-rows | 19.2 | 16.8 | 83.7 | 16.7 | 15.8 | 10326.7 |
| cmp/memory/sum-cols | 52.4 | 52.3 | 54.8 | 53.5 | 54.3 | 1235.8 |
| cmp/numeric/matmul-f64 | 2.37 | 2.37 | 6.99 | 2.22 | 2.28 | 487.3 |
| cmp/numeric/matmul-u64 | 4.78 | 4.91 | 7.73 | 4.35 | 5.66 | 645.0 |
| cmp/numeric/mandelbrot | 40.8 | 31.2 | 31.1 | 30.9 | 31.1 | 766.2 |
| cmp/primes/sieve | 54.1 | 28.0 | 40.9 | 25.9 | 29.7 | 899.9 |
| cmp/primes/miller-rabin | 46.2 | 43.4 | 46.0 | 43.4 | 43.3 | 1190.0 |
| cmp/primes/gcd | 164.9 | 163.2 | 166.4 | 163.0 | 163.8 | 2507.1 |
| cmp/search/binary-search | 111.7 | 112.7 | 263.1 | 100.7 | 99.4 | 3042.4 |
| cmp/search/open-addressing | 40.2 | 44.4 | 45.0 | 45.5 | 40.2 | 1913.6 |
| cmp/sort10/bubble | 44.2 | 36.5 | 41.7 | 35.9 | 36.1 | 1607.5 |
| cmp/sort10/selection | 48.4 | 36.3 | 25.8 | 7.55 | 7.44 | 683.7 |
| cmp/sort10/insertion | 6.67 | 7.83 | 6.41 | 7.38 | 6.50 | 740.7 |
| cmp/sort10/shell | 87.3 | 84.0 | 88.0 | 75.6 | 76.1 | 2853.5 |
| cmp/sort10/comb | 74.4 | 72.3 | 73.3 | 63.5 | 63.2 | 3016.1 |
| cmp/sort10/quick | 45.6 | 44.7 | 45.8 | 44.9 | 46.9 | 771.0 |
| cmp/sort10/merge | 63.1 | 62.9 | 65.3 | 44.4 | 46.0 | 1258.0 |
| cmp/sort10/heap | 57.7 | 52.9 | 75.2 | 44.4 | 45.2 | 2022.4 |
| cmp/sort10/radix | 4.26 | 3.82 | 4.15 | 3.81 | 3.79 | 712.9 |
| cmp/sort10/std-sort | 69.9 | 13.1 | 55.7 | 71.6 | 17.4 | 220.7 |
| cmp/strings/naive | 21.5 | 16.4 | 20.5 | 18.7 | 17.1 | 418.9 |
| cmp/strings/kmp | 27.1 | 32.0 | 22.7 | 33.1 | 27.2 | 336.3 |
| cmp/strings/rabin-karp | 12.5 | 12.4 | 12.5 | 12.5 | 12.5 | 1243.4 |
| cmp/vec/push-grow | 56.7 | 17.1 | 90.5 | 13.9 | 49.1 | 367.8 |
| cmp/vec/push-reserved | 20.1 | 16.7 | 15.5 | 13.8 | 29.7 | 349.6 |
| cmp/vec/index-sum | 42.7 | 14.2 | 31.3 | 14.1 | 14.3 | 4372.5 |
| cmp/vec/pop-all | 25.8 | 9.13 | 14.3 | 9.02 | 9.12 | 1405.4 |
| cmp/vec/reverse | 48.3 | 18.9 | 21.4 | 21.3 | 19.6 | 27.6 |
| cmp/vec/clone | 195.5 | 22.7 | 52.3 | 23.2 | 23.3 | 307.7 |
| cmp/vec/struct-vec | 29.4 | 12.8 | 47.9 | 7.80 | 21.9 | 1613.9 |
| cmp/vec/insert-front | 67.5 | 54.5 | 51.5 | 54.4 | 54.6 | 132.6 |
| cmp/vec/string-build | 104.2 | 30.3 | 118.1 | 28.4 | 125.7 | 1166.9 |

## Case system time (ms, measured in the program)

| case | xl | rs | go | c | cpp | py |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| cmp/dp/lcs | 0.75 | 0.52 | 0.61 | 0.58 | 0.42 | 13.9 |
| cmp/dp/levenshtein | 0.17 | 0.06 | 0.26 | 0.12 | 0.11 | 13.9 |
| cmp/dp/knapsack | 0.24 | 0.10 | 0.16 | 0.01 | 0.01 | 6.30 |
| cmp/fileio/write-seq | 26.3 | 24.9 | 26.8 | 26.2 | 26.4 | 25.5 |
| cmp/fileio/read-seq | 8.21 | 7.84 | 8.26 | 7.78 | 8.01 | 14.3 |
| cmp/fileio/small-files | 156.1 | 156.2 | 165.5 | 171.6 | 170.8 | 154.0 |
| cmp/fileio/small-writes | 140.9 | 142.0 | 143.2 | 140.6 | 141.6 | 144.0 |
| cmp/fileio/lines | 8.37 | 8.20 | 8.16 | 7.13 | 8.46 | 16.4 |
| cmp/graph/bfs-grid | 0.07 | 0.39 | 0.37 | 0.34 | 0.05 | 7.09 |
| cmp/graph/dijkstra | 0.19 | 0.14 | 0.30 | 0.12 | 0.18 | 2.68 |
| cmp/graph/union-find | 0.02 | 0.01 | 0.06 | 0.03 | 0.01 | 3.33 |
| cmp/hash/fnv1a | 0.09 | 0.08 | 0.12 | 0.04 | 0.06 | 6.68 |
| cmp/hash/crc32 | 0.10 | 0.07 | 0.18 | 0.08 | 0.07 | 3.43 |
| cmp/hash/adler32 | 0.10 | 0.10 | 0.20 | 0.09 | 0.08 | 2.10 |
| cmp/hash/djb2 | 0.03 | 0.03 | 0.06 | 0.04 | 0.03 | 3.11 |
| cmp/hash/xxh64-words | 0.02 | 0.02 | 0.04 | 0.02 | 0.02 | 11.9 |
| cmp/hash/splitmix64 | 0.04 | 0.03 | 0.11 | 0.03 | 0.02 | 11.7 |
| cmp/hashmap/insert | 4.66 | 5.04 | 4.43 | 3.99 | 5.80 | 5.99 |
| cmp/hashmap/lookup-hit | 1.74 | 0.22 | 0.37 | 0.12 | 0.22 | 4.92 |
| cmp/hashmap/lookup-miss | 0.05 | 0.02 | 0.20 | 0.08 | 0.23 | 1.71 |
| cmp/hashmap/remove | 0.03 | 0.02 | 0.07 | 0.02 | 0.06 | 0.31 |
| cmp/hashmap/iterate | 0.11 | 0.03 | 0.23 | 0.09 | 0.28 | 1.49 |
| cmp/hashmap/string-keys | 3.69 | 3.16 | 2.71 | 2.08 | 1.70 | 3.67 |
| cmp/memory/memcpy | 0.48 | 0.42 | 0.59 | 0.64 | 0.04 | 0.66 |
| cmp/memory/memset | 0.06 | 0.05 | 0.62 | 0.05 | 0.03 | 6.82 |
| cmp/memory/memmove | 0.30 | 0.23 | 0.31 | 0.33 | 0.06 | 0.43 |
| cmp/memory/alloc-small | 2.93 | 5.72 | 5.31 | 2.24 | 2.29 | 46.6 |
| cmp/memory/pointer-chase | 0.40 | 0.43 | 0.76 | 0.41 | 0.40 | 0.24 |
| cmp/memory/sum-rows | 0.33 | 0.37 | 0.47 | 0.35 | 0.04 | 21.1 |
| cmp/memory/sum-cols | 0.46 | 0.31 | 0.52 | 0.52 | 0.63 | 5.87 |
| cmp/numeric/matmul-f64 | 0.01 | 0.04 | 0.08 | 0.04 | 0.01 | 2.98 |
| cmp/numeric/matmul-u64 | 0.01 | 0.03 | 0.08 | 0.03 | 0.01 | 1.66 |
| cmp/numeric/mandelbrot | 0.05 | 0.02 | 0.11 | 0.03 | 0.04 | 0.89 |
| cmp/primes/sieve | 0.93 | 0.80 | 1.17 | 0.82 | 0.89 | 2.48 |
| cmp/primes/miller-rabin | 0.04 | 0.06 | 0.11 | 0.05 | 0.03 | 2.93 |
| cmp/primes/gcd | 0.24 | 0.23 | 0.36 | 0.22 | 0.22 | 4.18 |
| cmp/search/binary-search | 0.19 | 0.16 | 0.52 | 0.15 | 0.14 | 5.98 |
| cmp/search/open-addressing | 0.13 | 1.50 | 1.79 | 1.51 | 0.34 | 9.15 |
| cmp/sort10/bubble | 0.07 | 0.03 | 0.12 | 0.04 | 0.07 | 2.19 |
| cmp/sort10/selection | 0.06 | 0.04 | 0.07 | 0.00 | 0.00 | 1.38 |
| cmp/sort10/insertion | 0.01 | 0.01 | 0.06 | 0.01 | 0.00 | 0.76 |
| cmp/sort10/shell | 0.12 | 0.09 | 0.17 | 0.07 | 0.15 | 4.26 |
| cmp/sort10/comb | 0.09 | 0.09 | 0.15 | 0.07 | 0.06 | 4.69 |
| cmp/sort10/quick | 0.05 | 0.06 | 0.11 | 0.05 | 0.06 | 2.98 |
| cmp/sort10/merge | 0.08 | 0.09 | 0.13 | 0.06 | 0.07 | 4.71 |
| cmp/sort10/heap | 0.07 | 0.07 | 0.16 | 0.07 | 0.05 | 2.73 |
| cmp/sort10/radix | 0.02 | 0.01 | 0.01 | 0.01 | 0.01 | 2.94 |
| cmp/sort10/std-sort | 0.45 | 0.34 | 0.23 | 0.21 | 0.04 | 1.14 |
| cmp/strings/naive | 0.03 | 0.01 | 0.07 | 0.04 | 0.01 | 0.69 |
| cmp/strings/kmp | 0.06 | 0.05 | 0.06 | 0.05 | 0.05 | 1.70 |
| cmp/strings/rabin-karp | 0.02 | 0.01 | 0.02 | 0.02 | 0.01 | 2.19 |
| cmp/vec/push-grow | 23.6 | 7.45 | 24.6 | 6.70 | 18.4 | 39.3 |
| cmp/vec/push-reserved | 7.20 | 7.26 | 6.98 | 6.69 | 7.04 | 37.7 |
| cmp/vec/index-sum | 0.74 | 0.80 | 0.84 | 0.76 | 0.70 | 34.5 |
| cmp/vec/pop-all | 1.78 | 1.75 | 1.70 | 1.73 | 1.78 | 7.13 |
| cmp/vec/reverse | 0.35 | 0.37 | 0.36 | 0.39 | 0.36 | 2.96 |
| cmp/vec/clone | 39.2 | 3.63 | 10.9 | 3.91 | 3.94 | 23.1 |
| cmp/vec/struct-vec | 10.1 | 3.25 | 13.3 | 3.14 | 8.93 | 47.3 |
| cmp/vec/insert-front | 0.07 | 0.08 | 0.19 | 0.11 | 0.09 | 0.09 |
| cmp/vec/string-build | 5.59 | 2.26 | 12.4 | 2.15 | 6.92 | 4.57 |

## Case memory growth (MiB the case raised the peak)

| case | xl | rs | go | c | cpp | py |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| cmp/dp/lcs | 0.0 | 0.0 | 0.1 | 0.0 | 0.0 | 0.1 |
| cmp/dp/levenshtein | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 |
| cmp/dp/knapsack | 0.0 | 0.2 | 0.2 | 0.2 | 0.0 | 0.6 |
| cmp/fileio/write-seq | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 |
| cmp/fileio/read-seq | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 |
| cmp/fileio/small-files | 0.0 | 0.0 | 0.4 | 0.0 | 0.0 | 0.0 |
| cmp/fileio/small-writes | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 |
| cmp/fileio/lines | 0.1 | 0.1 | 0.0 | 0.1 | 0.0 | 0.0 |
| cmp/graph/bfs-grid | 0.0 | 6.9 | 6.9 | 6.9 | 0.0 | 89.0 |
| cmp/graph/dijkstra | 3.2 | 1.7 | 0.7 | 1.7 | 3.1 | 6.7 |
| cmp/graph/union-find | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 |
| cmp/hash/fnv1a | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 16.0 |
| cmp/hash/crc32 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 16.0 |
| cmp/hash/adler32 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 16.0 |
| cmp/hash/djb2 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 16.0 |
| cmp/hash/xxh64-words | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 |
| cmp/hash/splitmix64 | 0.0 | 0.0 | 0.1 | 0.0 | 0.0 | 0.0 |
| cmp/hashmap/insert | 64.4 | 68.3 | 43.2 | 64.2 | 56.0 | 109.6 |
| cmp/hashmap/lookup-hit | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 |
| cmp/hashmap/lookup-miss | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 3.5 |
| cmp/hashmap/remove | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 |
| cmp/hashmap/iterate | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 |
| cmp/hashmap/string-keys | 64.3 | 66.3 | 46.4 | 48.1 | 35.7 | 41.4 |
| cmp/memory/memcpy | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 |
| cmp/memory/memset | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 128.1 |
| cmp/memory/memmove | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 |
| cmp/memory/alloc-small | 68.7 | 99.7 | 66.7 | 38.3 | 38.3 | 185.9 |
| cmp/memory/pointer-chase | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 |
| cmp/memory/sum-rows | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 |
| cmp/memory/sum-cols | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 |
| cmp/numeric/matmul-f64 | 0.0 | 0.5 | 0.5 | 0.5 | 0.0 | 2.0 |
| cmp/numeric/matmul-u64 | 0.0 | 0.5 | 0.5 | 0.5 | 0.0 | 3.0 |
| cmp/numeric/mandelbrot | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 |
| cmp/primes/sieve | 19.1 | 19.1 | 19.7 | 19.1 | 19.1 | 19.0 |
| cmp/primes/miller-rabin | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 |
| cmp/primes/gcd | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 |
| cmp/search/binary-search | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 |
| cmp/search/open-addressing | 0.0 | 32.0 | 32.3 | 32.0 | 0.0 | 79.3 |
| cmp/sort10/bubble | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 |
| cmp/sort10/selection | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 |
| cmp/sort10/insertion | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 |
| cmp/sort10/shell | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 |
| cmp/sort10/comb | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 |
| cmp/sort10/quick | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 |
| cmp/sort10/merge | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 1.0 |
| cmp/sort10/heap | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 |
| cmp/sort10/radix | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 |
| cmp/sort10/std-sort | 7.6 | 7.7 | 0.0 | 0.0 | 0.0 | 3.9 |
| cmp/strings/naive | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 |
| cmp/strings/kmp | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 |
| cmp/strings/rabin-karp | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 |
| cmp/vec/push-grow | 272.2 | 154.7 | 364.2 | 154.7 | 408.7 | 767.4 |
| cmp/vec/push-reserved | 152.6 | 152.6 | 153.4 | 152.6 | 152.6 | 765.3 |
| cmp/vec/index-sum | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 |
| cmp/vec/pop-all | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 |
| cmp/vec/reverse | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 |
| cmp/vec/clone | 76.3 | 76.3 | 77.0 | 76.3 | 76.3 | 152.6 |
| cmp/vec/struct-vec | 144.2 | 78.4 | 202.0 | 78.4 | 204.4 | 805.9 |
| cmp/vec/insert-front | 0.5 | 0.3 | 1.4 | 0.3 | 0.5 | 1.2 |
| cmp/vec/string-build | 75.1 | 54.6 | 112.9 | 54.6 | 148.6 | 54.5 |

## Case peak memory (MiB at the end of the case)

| case | xl | rs | go | c | cpp | py |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| cmp/dp/lcs | 1.6 | 1.7 | 4.1 | 1.6 | 1.6 | 13.5 |
| cmp/dp/levenshtein | 1.6 | 1.7 | 4.1 | 1.6 | 1.6 | 13.7 |
| cmp/dp/knapsack | 1.7 | 1.8 | 4.3 | 1.7 | 1.7 | 14.2 |
| cmp/fileio/write-seq | 1.6 | 1.8 | 4.3 | 1.6 | 1.6 | 14.6 |
| cmp/fileio/read-seq | 1.6 | 1.8 | 4.3 | 1.6 | 1.6 | 14.6 |
| cmp/fileio/small-files | 1.6 | 1.8 | 4.7 | 1.6 | 1.6 | 14.7 |
| cmp/fileio/small-writes | 1.6 | 1.8 | 4.2 | 1.6 | 1.6 | 14.5 |
| cmp/fileio/lines | 16.9 | 17.0 | 20.1 | 16.9 | 16.9 | 92.8 |
| cmp/graph/bfs-grid | 20.9 | 19.3 | 22.3 | 19.2 | 20.9 | 141.5 |
| cmp/graph/dijkstra | 26.9 | 25.6 | 27.8 | 25.5 | 26.8 | 221.2 |
| cmp/graph/union-find | 9.2 | 9.4 | 12.2 | 9.2 | 9.2 | 59.8 |
| cmp/hash/fnv1a | 17.6 | 17.7 | 20.6 | 17.6 | 17.5 | 47.7 |
| cmp/hash/crc32 | 17.6 | 17.7 | 20.7 | 17.6 | 17.5 | 47.8 |
| cmp/hash/adler32 | 17.6 | 17.7 | 20.7 | 17.6 | 17.5 | 47.8 |
| cmp/hash/djb2 | 17.6 | 17.7 | 20.7 | 17.6 | 17.5 | 47.8 |
| cmp/hash/xxh64-words | 33.6 | 33.7 | 36.7 | 33.6 | 33.5 | 240.5 |
| cmp/hash/splitmix64 | 1.6 | 1.7 | 4.1 | 1.6 | 1.5 | 13.8 |
| cmp/hashmap/insert | 73.6 | 77.6 | 55.5 | 73.3 | 65.2 | 178.7 |
| cmp/hashmap/lookup-hit | 73.6 | 77.6 | 55.4 | 73.3 | 65.1 | 179.8 |
| cmp/hashmap/lookup-miss | 77.2 | 77.6 | 62.9 | 73.3 | 72.8 | 229.8 |
| cmp/hashmap/remove | 73.5 | 77.6 | 55.4 | 73.3 | 65.1 | 178.8 |
| cmp/hashmap/iterate | 73.6 | 77.6 | 55.3 | 73.3 | 65.1 | 178.9 |
| cmp/hashmap/string-keys | 119.3 | 106.3 | 82.7 | 72.7 | 60.2 | 125.7 |
| cmp/memory/memcpy | 129.6 | 129.7 | 133.0 | 129.6 | 129.6 | 144.4 |
| cmp/memory/memset | 65.6 | 65.7 | 68.7 | 65.5 | 65.6 | 208.3 |
| cmp/memory/memmove | 65.6 | 65.7 | 68.7 | 65.5 | 65.6 | 80.3 |
| cmp/memory/alloc-small | 70.3 | 101.4 | 71.0 | 39.9 | 39.9 | 200.2 |
| cmp/memory/pointer-chase | 65.6 | 65.7 | 68.7 | 65.5 | 65.6 | 80.3 |
| cmp/memory/sum-rows | 65.6 | 65.7 | 68.7 | 65.5 | 65.6 | 80.4 |
| cmp/memory/sum-cols | 65.6 | 65.7 | 68.7 | 65.5 | 65.6 | 80.4 |
| cmp/numeric/matmul-f64 | 4.9 | 3.8 | 5.7 | 3.0 | 3.3 | 21.0 |
| cmp/numeric/matmul-u64 | 4.9 | 3.8 | 5.7 | 3.0 | 3.3 | 21.8 |
| cmp/numeric/mandelbrot | 1.6 | 1.7 | 4.1 | 1.5 | 1.6 | 13.4 |
| cmp/primes/sieve | 20.6 | 20.8 | 23.8 | 20.6 | 20.6 | 32.5 |
| cmp/primes/miller-rabin | 1.6 | 1.7 | 4.1 | 1.5 | 1.6 | 13.4 |
| cmp/primes/gcd | 1.6 | 1.7 | 4.1 | 1.5 | 1.6 | 13.5 |
| cmp/search/binary-search | 9.6 | 9.7 | 12.7 | 9.6 | 9.6 | 55.6 |
| cmp/search/open-addressing | 33.6 | 33.7 | 36.9 | 33.6 | 33.6 | 124.6 |
| cmp/sort10/bubble | 1.6 | 1.8 | 4.2 | 1.6 | 1.6 | 14.5 |
| cmp/sort10/selection | 1.6 | 1.8 | 4.2 | 1.6 | 1.6 | 14.4 |
| cmp/sort10/insertion | 1.6 | 1.8 | 4.2 | 1.6 | 1.6 | 14.4 |
| cmp/sort10/shell | 9.2 | 9.3 | 12.3 | 9.2 | 9.2 | 54.3 |
| cmp/sort10/comb | 9.2 | 9.3 | 12.3 | 9.2 | 9.2 | 54.4 |
| cmp/sort10/quick | 9.2 | 9.3 | 12.3 | 9.2 | 9.2 | 54.3 |
| cmp/sort10/merge | 16.8 | 17.0 | 20.2 | 16.9 | 16.9 | 93.9 |
| cmp/sort10/heap | 9.2 | 9.3 | 12.3 | 9.2 | 9.2 | 54.3 |
| cmp/sort10/radix | 16.9 | 17.0 | 20.2 | 16.9 | 16.9 | 92.6 |
| cmp/sort10/std-sort | 16.8 | 17.0 | 12.3 | 9.2 | 9.2 | 58.3 |
| cmp/strings/naive | 9.6 | 9.7 | 12.7 | 9.6 | 9.6 | 23.4 |
| cmp/strings/kmp | 9.6 | 9.7 | 12.6 | 9.6 | 9.6 | 23.6 |
| cmp/strings/rabin-karp | 9.6 | 9.7 | 12.6 | 9.6 | 9.6 | 23.5 |
| cmp/vec/push-grow | 273.8 | 156.4 | 368.1 | 156.3 | 410.3 | 781.7 |
| cmp/vec/push-reserved | 154.1 | 154.3 | 157.5 | 154.1 | 154.1 | 779.6 |
| cmp/vec/index-sum | 154.1 | 154.3 | 157.5 | 154.1 | 154.1 | 1088.1 |
| cmp/vec/pop-all | 306.7 | 306.9 | 310.3 | 306.7 | 306.7 | 321.5 |
| cmp/vec/reverse | 77.8 | 78.0 | 81.1 | 77.8 | 77.8 | 552.2 |
| cmp/vec/clone | 154.2 | 154.3 | 158.1 | 154.2 | 154.2 | 704.9 |
| cmp/vec/struct-vec | 145.8 | 80.1 | 206.1 | 79.9 | 206.0 | 820.3 |
| cmp/vec/insert-front | 2.1 | 2.0 | 5.4 | 1.9 | 2.1 | 15.5 |
| cmp/vec/string-build | 76.7 | 56.3 | 117.0 | 56.1 | 150.1 | 68.9 |

## Case minor page faults

| case | xl | rs | go | c | cpp | py |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| cmp/dp/lcs | 0 | 0 | 5 | 0 | 0 | 7 |
| cmp/dp/levenshtein | 0 | 0 | 3 | 0 | 0 | 2 |
| cmp/dp/knapsack | 0 | 10 | 11 | 10 | 0 | 39 |
| cmp/fileio/write-seq | 0 | 1 | 2 | 0 | 0 | 0 |
| cmp/fileio/read-seq | 0 | 0 | 3 | 0 | 0 | 0 |
| cmp/fileio/small-files | 1 | 3 | 26 | 0 | 0 | 1 |
| cmp/fileio/small-writes | 0 | 1 | 1 | 0 | 0 | 0 |
| cmp/fileio/lines | 4 | 5 | 1 | 4 | 0 | 0 |
| cmp/graph/bfs-grid | 0 | 439 | 440 | 439 | 0 | 5699 |
| cmp/graph/dijkstra | 203 | 107 | 47 | 106 | 198 | 426 |
| cmp/graph/union-find | 0 | 0 | 1 | 0 | 0 | 0 |
| cmp/hash/fnv1a | 0 | 0 | 1 | 0 | 0 | 1026 |
| cmp/hash/crc32 | 0 | 0 | 1 | 0 | 0 | 1026 |
| cmp/hash/adler32 | 1 | 0 | 1 | 0 | 0 | 1026 |
| cmp/hash/djb2 | 0 | 0 | 1 | 0 | 0 | 1026 |
| cmp/hash/xxh64-words | 0 | 0 | 1 | 0 | 0 | 0 |
| cmp/hash/splitmix64 | 0 | 0 | 4 | 0 | 0 | 0 |
| cmp/hashmap/insert | 4120 | 4372 | 2763 | 4106 | 3581 | 7013 |
| cmp/hashmap/lookup-hit | 0 | 0 | 1 | 0 | 0 | 0 |
| cmp/hashmap/lookup-miss | 0 | 0 | 1 | 0 | 0 | 226 |
| cmp/hashmap/remove | 0 | 0 | 1 | 0 | 0 | 0 |
| cmp/hashmap/iterate | 0 | 0 | 1 | 0 | 0 | 0 |
| cmp/hashmap/string-keys | 4113 | 4243 | 2968 | 3080 | 2286 | 2751 |
| cmp/memory/memcpy | 0 | 0 | 1 | 0 | 0 | 0 |
| cmp/memory/memset | 0 | 0 | 1 | 0 | 0 | 8196 |
| cmp/memory/memmove | 0 | 0 | 1 | 0 | 0 | 0 |
| cmp/memory/alloc-small | 4396 | 6381 | 4277 | 2453 | 2453 | 40763 |
| cmp/memory/pointer-chase | 0 | 0 | 1 | 0 | 0 | 0 |
| cmp/memory/sum-rows | 0 | 0 | 1 | 0 | 0 | 0 |
| cmp/memory/sum-cols | 0 | 0 | 1 | 0 | 0 | 0 |
| cmp/numeric/matmul-f64 | 0 | 32 | 33 | 32 | 0 | 128 |
| cmp/numeric/matmul-u64 | 0 | 32 | 33 | 32 | 0 | 194 |
| cmp/numeric/mandelbrot | 0 | 0 | 2 | 0 | 0 | 0 |
| cmp/primes/sieve | 1221 | 1222 | 1264 | 1222 | 1222 | 1222 |
| cmp/primes/miller-rabin | 0 | 0 | 1 | 0 | 0 | 0 |
| cmp/primes/gcd | 0 | 0 | 3 | 0 | 0 | 0 |
| cmp/search/binary-search | 0 | 0 | 1 | 0 | 0 | 0 |
| cmp/search/open-addressing | 0 | 2048 | 2065 | 2048 | 0 | 5074 |
| cmp/sort10/bubble | 1 | 0 | 2 | 0 | 0 | 0 |
| cmp/sort10/selection | 0 | 0 | 2 | 0 | 0 | 0 |
| cmp/sort10/insertion | 0 | 0 | 1 | 0 | 0 | 0 |
| cmp/sort10/shell | 0 | 0 | 1 | 0 | 0 | 0 |
| cmp/sort10/comb | 0 | 0 | 1 | 0 | 0 | 0 |
| cmp/sort10/quick | 0 | 0 | 2 | 0 | 0 | 1 |
| cmp/sort10/merge | 0 | 0 | 3 | 0 | 0 | 1602 |
| cmp/sort10/heap | 0 | 0 | 1 | 0 | 0 | 0 |
| cmp/sort10/radix | 1 | 0 | 3 | 0 | 0 | 1 |
| cmp/sort10/std-sort | 489 | 490 | 2 | 0 | 0 | 249 |
| cmp/strings/naive | 0 | 0 | 1 | 0 | 0 | 0 |
| cmp/strings/kmp | 0 | 0 | 1 | 0 | 0 | 0 |
| cmp/strings/rabin-karp | 0 | 0 | 1 | 0 | 0 | 0 |
| cmp/vec/push-grow | 26165 | 9902 | 23312 | 9902 | 26160 | 49119 |
| cmp/vec/push-reserved | 9766 | 9767 | 9817 | 9767 | 9767 | 48985 |
| cmp/vec/index-sum | 0 | 0 | 1 | 0 | 0 | 0 |
| cmp/vec/pop-all | 0 | 0 | 1 | 0 | 0 | 0 |
| cmp/vec/reverse | 0 | 0 | 1 | 0 | 0 | 0 |
| cmp/vec/clone | 48830 | 4885 | 4938 | 4885 | 4885 | 9768 |
| cmp/vec/struct-vec | 13088 | 5019 | 12935 | 5018 | 13084 | 51580 |
| cmp/vec/insert-front | 35 | 22 | 88 | 22 | 34 | 81 |
| cmp/vec/string-build | 7206 | 3493 | 7227 | 3493 | 9511 | 3489 |

## Case context switches

| case | xl | rs | go | c | cpp | py |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| cmp/dp/lcs | 19 | 12 | 119 | 9 | 38 | 802 |
| cmp/dp/levenshtein | 0 | 1 | 58 | 0 | 0 | 1053 |
| cmp/dp/knapsack | 0 | 0 | 55 | 0 | 0 | 106 |
| cmp/fileio/write-seq | 315 | 297 | 423 | 330 | 290 | 327 |
| cmp/fileio/read-seq | 3 | 0 | 61 | 0 | 2 | 96 |
| cmp/fileio/small-files | 82 | 16 | 2605 | 106 | 139 | 203 |
| cmp/fileio/small-writes | 3 | 7 | 829 | 4 | 15 | 7 |
| cmp/fileio/lines | 85 | 81 | 137 | 51 | 156 | 121 |
| cmp/graph/bfs-grid | 0 | 0 | 2 | 0 | 0 | 0 |
| cmp/graph/dijkstra | 0 | 0 | 24 | 0 | 0 | 3 |
| cmp/graph/union-find | 0 | 0 | 21 | 0 | 0 | 26 |
| cmp/hash/fnv1a | 0 | 0 | 5 | 0 | 0 | 11 |
| cmp/hash/crc32 | 0 | 0 | 11 | 0 | 0 | 11 |
| cmp/hash/adler32 | 0 | 0 | 11 | 0 | 0 | 3 |
| cmp/hash/djb2 | 0 | 0 | 3 | 0 | 0 | 10 |
| cmp/hash/xxh64-words | 0 | 0 | 3 | 0 | 0 | 95 |
| cmp/hash/splitmix64 | 0 | 0 | 57 | 0 | 0 | 339 |
| cmp/hashmap/insert | 226 | 194 | 301 | 136 | 314 | 5 |
| cmp/hashmap/lookup-hit | 215 | 2 | 14 | 0 | 24 | 792 |
| cmp/hashmap/lookup-miss | 0 | 0 | 10 | 0 | 0 | 3 |
| cmp/hashmap/remove | 0 | 0 | 5 | 0 | 0 | 0 |
| cmp/hashmap/iterate | 0 | 0 | 23 | 0 | 2 | 3 |
| cmp/hashmap/string-keys | 0 | 0 | 119 | 0 | 0 | 1 |
| cmp/memory/memcpy | 0 | 0 | 3 | 0 | 0 | 0 |
| cmp/memory/memset | 0 | 0 | 43 | 0 | 0 | 2 |
| cmp/memory/memmove | 0 | 0 | 4 | 0 | 0 | 0 |
| cmp/memory/alloc-small | 0 | 0 | 346 | 0 | 0 | 5 |
| cmp/memory/pointer-chase | 0 | 0 | 39 | 0 | 1 | 0 |
| cmp/memory/sum-rows | 0 | 0 | 12 | 0 | 0 | 1310 |
| cmp/memory/sum-cols | 1 | 0 | 13 | 1 | 16 | 1096 |
| cmp/numeric/matmul-f64 | 0 | 0 | 49 | 0 | 1 | 322 |
| cmp/numeric/matmul-u64 | 0 | 0 | 50 | 0 | 0 | 116 |
| cmp/numeric/mandelbrot | 0 | 0 | 58 | 0 | 0 | 3 |
| cmp/primes/sieve | 0 | 0 | 94 | 0 | 0 | 113 |
| cmp/primes/miller-rabin | 0 | 0 | 61 | 0 | 0 | 29 |
| cmp/primes/gcd | 1 | 1 | 76 | 1 | 1 | 45 |
| cmp/search/binary-search | 1 | 0 | 70 | 2 | 0 | 581 |
| cmp/search/open-addressing | 0 | 0 | 88 | 0 | 3 | 23 |
| cmp/sort10/bubble | 0 | 0 | 59 | 1 | 0 | 13 |
| cmp/sort10/selection | 0 | 0 | 56 | 0 | 0 | 20 |
| cmp/sort10/insertion | 0 | 0 | 53 | 0 | 0 | 17 |
| cmp/sort10/shell | 0 | 1 | 15 | 1 | 0 | 65 |
| cmp/sort10/comb | 0 | 1 | 12 | 0 | 0 | 45 |
| cmp/sort10/quick | 0 | 0 | 10 | 0 | 0 | 17 |
| cmp/sort10/merge | 0 | 0 | 11 | 0 | 1 | 7 |
| cmp/sort10/heap | 0 | 0 | 12 | 0 | 0 | 13 |
| cmp/sort10/radix | 0 | 0 | 1 | 0 | 0 | 9 |
| cmp/sort10/std-sort | 0 | 0 | 15 | 0 | 0 | 16 |
| cmp/strings/naive | 0 | 0 | 3 | 0 | 0 | 8 |
| cmp/strings/kmp | 0 | 5 | 3 | 0 | 0 | 0 |
| cmp/strings/rabin-karp | 0 | 0 | 1 | 0 | 0 | 57 |
| cmp/vec/push-grow | 0 | 0 | 6803 | 0 | 0 | 16 |
| cmp/vec/push-reserved | 0 | 0 | 92 | 0 | 0 | 2 |
| cmp/vec/index-sum | 0 | 0 | 3 | 0 | 0 | 72 |
| cmp/vec/pop-all | 0 | 0 | 3 | 0 | 0 | 3 |
| cmp/vec/reverse | 0 | 0 | 3 | 0 | 0 | 0 |
| cmp/vec/clone | 1 | 0 | 3616 | 0 | 0 | 88 |
| cmp/vec/struct-vec | 0 | 0 | 3712 | 0 | 0 | 4 |
| cmp/vec/insert-front | 0 | 0 | 60 | 0 | 1 | 1 |
| cmp/vec/string-build | 1 | 0 | 8545 | 0 | 0 | 18 |

## Case process wall time (ms, the whole process of the case)

| case | xl | rs | go | c | cpp | py |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| cmp/dp/lcs | 52.6 | 46.1 | 49.5 | 44.9 | 45.9 | 1198.0 |
| cmp/dp/levenshtein | 27.3 | 15.4 | 30.7 | 15.7 | 15.5 | 1200.9 |
| cmp/dp/knapsack | 11.4 | 10.7 | 14.2 | 6.03 | 5.74 | 567.6 |
| cmp/fileio/write-seq | 51.2 | 53.3 | 53.3 | 74.6 | 47.4 | 78.4 |
| cmp/fileio/read-seq | 75.9 | 77.2 | 81.9 | 77.9 | 86.7 | 1319.6 |
| cmp/fileio/small-files | 165.6 | 163.2 | 169.0 | 183.8 | 180.1 | 207.6 |
| cmp/fileio/small-writes | 149.0 | 151.4 | 156.4 | 150.5 | 150.3 | 196.5 |
| cmp/fileio/lines | 70.9 | 76.5 | 65.4 | 70.7 | 89.8 | 3567.2 |
| cmp/graph/bfs-grid | 34.1 | 19.8 | 25.5 | 19.4 | 19.2 | 1103.0 |
| cmp/graph/dijkstra | 37.3 | 25.5 | 41.7 | 26.0 | 25.3 | 1675.2 |
| cmp/graph/union-find | 26.8 | 20.9 | 26.8 | 20.9 | 21.4 | 1715.0 |
| cmp/hash/fnv1a | 84.2 | 61.3 | 70.8 | 61.0 | 60.8 | 6620.0 |
| cmp/hash/crc32 | 112.7 | 98.4 | 125.8 | 98.4 | 98.7 | 6657.1 |
| cmp/hash/adler32 | 133.8 | 95.1 | 120.2 | 98.3 | 101.1 | 5518.6 |
| cmp/hash/djb2 | 75.1 | 52.9 | 75.3 | 52.6 | 52.6 | 6420.2 |
| cmp/hash/xxh64-words | 29.9 | 24.1 | 28.1 | 24.6 | 24.5 | 8157.4 |
| cmp/hash/splitmix64 | 24.0 | 16.9 | 27.8 | 16.4 | 15.9 | 10203.5 |
| cmp/hashmap/insert | 66.8 | 56.4 | 59.4 | 37.2 | 176.9 | 360.3 |
| cmp/hashmap/lookup-hit | 217.5 | 109.3 | 121.1 | 61.3 | 210.7 | 736.1 |
| cmp/hashmap/lookup-miss | 136.8 | 73.1 | 105.7 | 65.4 | 188.3 | 915.5 |
| cmp/hashmap/remove | 92.8 | 63.4 | 74.5 | 44.6 | 155.3 | 364.8 |
| cmp/hashmap/iterate | 168.5 | 88.3 | 182.3 | 119.2 | 476.7 | 1502.4 |
| cmp/hashmap/string-keys | 189.6 | 109.1 | 81.6 | 101.9 | 89.1 | 267.5 |
| cmp/memory/memcpy | 51.6 | 43.5 | 52.2 | 43.9 | 44.9 | 817.1 |
| cmp/memory/memset | 42.1 | 32.1 | 360.6 | 42.0 | 35.9 | 4299.1 |
| cmp/memory/memmove | 55.5 | 45.7 | 57.4 | 45.0 | 46.0 | 4217.0 |
| cmp/memory/alloc-small | 37.5 | 63.1 | 36.1 | 52.5 | 60.7 | 1123.3 |
| cmp/memory/pointer-chase | 378.5 | 371.7 | 401.3 | 358.8 | 363.6 | 6309.3 |
| cmp/memory/sum-rows | 28.7 | 23.5 | 94.1 | 23.2 | 23.0 | 11402.4 |
| cmp/memory/sum-cols | 61.4 | 58.7 | 65.4 | 59.6 | 62.4 | 2313.1 |
| cmp/numeric/matmul-f64 | 4.37 | 3.97 | 8.86 | 3.69 | 3.70 | 517.3 |
| cmp/numeric/matmul-u64 | 6.56 | 6.49 | 9.65 | 5.91 | 7.08 | 672.5 |
| cmp/numeric/mandelbrot | 42.4 | 32.8 | 33.3 | 32.3 | 32.4 | 781.6 |
| cmp/primes/sieve | 81.3 | 29.9 | 43.0 | 27.7 | 31.5 | 918.6 |
| cmp/primes/miller-rabin | 47.7 | 45.0 | 47.9 | 44.8 | 44.8 | 1205.8 |
| cmp/primes/gcd | 166.4 | 165.1 | 168.7 | 164.8 | 165.6 | 2525.0 |
| cmp/search/binary-search | 115.6 | 115.0 | 266.2 | 103.1 | 101.9 | 3105.3 |
| cmp/search/open-addressing | 51.3 | 46.5 | 47.6 | 47.6 | 44.2 | 1989.3 |
| cmp/sort10/bubble | 45.4 | 38.2 | 43.7 | 37.3 | 37.7 | 1626.7 |
| cmp/sort10/selection | 49.7 | 37.9 | 27.7 | 8.91 | 8.79 | 702.6 |
| cmp/sort10/insertion | 7.89 | 9.25 | 8.24 | 8.62 | 7.84 | 759.3 |
| cmp/sort10/shell | 92.3 | 87.6 | 93.0 | 79.1 | 79.8 | 3155.0 |
| cmp/sort10/comb | 79.4 | 76.1 | 78.2 | 67.3 | 66.9 | 3308.3 |
| cmp/sort10/quick | 50.4 | 48.4 | 50.7 | 48.3 | 50.4 | 1059.6 |
| cmp/sort10/merge | 71.4 | 69.2 | 72.5 | 49.9 | 51.7 | 1800.5 |
| cmp/sort10/heap | 62.7 | 56.5 | 79.6 | 48.1 | 48.9 | 2312.4 |
| cmp/sort10/radix | 12.5 | 9.40 | 11.4 | 9.29 | 9.30 | 1260.8 |
| cmp/sort10/std-sort | 74.8 | 16.8 | 60.4 | 75.2 | 21.1 | 519.5 |
| cmp/strings/naive | 48.5 | 31.0 | 40.0 | 33.2 | 31.5 | 2692.5 |
| cmp/strings/kmp | 54.8 | 47.4 | 42.4 | 47.7 | 41.7 | 2555.7 |
| cmp/strings/rabin-karp | 39.8 | 27.1 | 31.7 | 26.9 | 26.8 | 3501.3 |
| cmp/vec/push-grow | 84.6 | 19.4 | 56.9 | 16.3 | 53.0 | 488.2 |
| cmp/vec/push-reserved | 48.1 | 19.0 | 18.1 | 15.9 | 32.0 | 471.9 |
| cmp/vec/index-sum | 113.0 | 53.7 | 101.0 | 53.6 | 55.4 | 9166.8 |
| cmp/vec/pop-all | 111.1 | 87.1 | 151.3 | 86.5 | 89.9 | 11732.1 |
| cmp/vec/reverse | 83.5 | 40.1 | 43.9 | 41.8 | 40.9 | 2407.8 |
| cmp/vec/clone | 231.2 | 44.4 | 66.3 | 44.2 | 45.5 | 2824.9 |
| cmp/vec/struct-vec | 41.3 | 14.8 | 31.0 | 9.84 | 24.6 | 1768.6 |
| cmp/vec/insert-front | 68.9 | 56.3 | 53.4 | 55.9 | 56.0 | 150.4 |
| cmp/vec/string-build | 106.1 | 32.2 | 72.6 | 30.2 | 127.9 | 1185.7 |

## Case process CPU time (ms)

| case | xl | rs | go | c | cpp | py |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| cmp/dp/lcs | 52.0 | 44.6 | 48.4 | 44.1 | 44.5 | 1130.0 |
| cmp/dp/levenshtein | 26.7 | 14.9 | 30.3 | 14.9 | 14.8 | 1195.6 |
| cmp/dp/knapsack | 11.0 | 10.1 | 14.1 | 5.41 | 5.18 | 565.2 |
| cmp/fileio/write-seq | 30.8 | 29.5 | 33.9 | 30.7 | 30.6 | 48.3 |
| cmp/fileio/read-seq | 55.7 | 56.7 | 59.7 | 53.9 | 57.7 | 1299.0 |
| cmp/fileio/small-files | 158.4 | 159.6 | 171.7 | 174.4 | 173.6 | 176.4 |
| cmp/fileio/small-writes | 147.2 | 149.3 | 155.3 | 147.0 | 148.1 | 188.9 |
| cmp/fileio/lines | 54.9 | 63.7 | 56.0 | 64.0 | 71.0 | 3524.0 |
| cmp/graph/bfs-grid | 33.7 | 19.3 | 25.2 | 18.7 | 18.5 | 1076.2 |
| cmp/graph/dijkstra | 36.6 | 24.9 | 41.7 | 25.2 | 24.5 | 1672.7 |
| cmp/graph/union-find | 26.4 | 20.4 | 26.6 | 20.3 | 20.7 | 1712.9 |
| cmp/hash/fnv1a | 83.8 | 60.7 | 70.5 | 60.4 | 60.1 | 6605.6 |
| cmp/hash/crc32 | 112.2 | 97.8 | 125.5 | 97.6 | 97.9 | 6650.9 |
| cmp/hash/adler32 | 133.3 | 94.4 | 119.9 | 97.6 | 100.4 | 5514.2 |
| cmp/hash/djb2 | 74.6 | 52.4 | 75.3 | 51.9 | 51.9 | 6310.6 |
| cmp/hash/xxh64-words | 29.5 | 23.6 | 28.0 | 23.8 | 23.8 | 8143.3 |
| cmp/hash/splitmix64 | 23.4 | 16.4 | 27.6 | 15.9 | 15.3 | 10173.2 |
| cmp/hashmap/insert | 64.4 | 54.3 | 58.7 | 36.1 | 173.5 | 333.8 |
| cmp/hashmap/lookup-hit | 215.6 | 108.0 | 121.4 | 60.1 | 208.1 | 696.7 |
| cmp/hashmap/lookup-miss | 136.0 | 71.8 | 105.9 | 64.1 | 187.3 | 912.9 |
| cmp/hashmap/remove | 92.0 | 62.3 | 74.5 | 43.4 | 154.3 | 362.1 |
| cmp/hashmap/iterate | 167.7 | 87.4 | 183.1 | 118.0 | 475.7 | 1499.6 |
| cmp/hashmap/string-keys | 188.6 | 107.8 | 117.3 | 100.6 | 88.1 | 265.1 |
| cmp/memory/memcpy | 51.1 | 42.2 | 52.3 | 42.4 | 43.5 | 812.1 |
| cmp/memory/memset | 41.7 | 31.5 | 360.1 | 41.0 | 35.1 | 4295.5 |
| cmp/memory/memmove | 54.9 | 44.6 | 56.7 | 43.9 | 44.8 | 4212.7 |
| cmp/memory/alloc-small | 36.4 | 61.9 | 76.6 | 51.5 | 60.0 | 1121.2 |
| cmp/memory/pointer-chase | 378.0 | 370.9 | 401.0 | 357.6 | 362.4 | 6303.6 |
| cmp/memory/sum-rows | 28.2 | 22.4 | 93.5 | 21.8 | 21.8 | 11375.0 |
| cmp/memory/sum-cols | 61.2 | 57.7 | 64.7 | 58.5 | 61.1 | 2305.9 |
| cmp/numeric/matmul-f64 | 4.03 | 3.63 | 8.62 | 3.18 | 3.25 | 510.2 |
| cmp/numeric/matmul-u64 | 6.21 | 6.13 | 9.39 | 5.37 | 6.61 | 663.8 |
| cmp/numeric/mandelbrot | 41.9 | 32.3 | 32.9 | 31.8 | 31.9 | 779.7 |
| cmp/primes/sieve | 80.8 | 29.3 | 42.7 | 26.9 | 30.8 | 915.3 |
| cmp/primes/miller-rabin | 47.3 | 44.5 | 47.7 | 44.3 | 44.3 | 1203.7 |
| cmp/primes/gcd | 165.9 | 164.5 | 168.3 | 164.1 | 164.9 | 2520.8 |
| cmp/search/binary-search | 115.0 | 114.5 | 266.0 | 102.4 | 101.1 | 3077.0 |
| cmp/search/open-addressing | 50.7 | 45.8 | 47.2 | 46.6 | 43.2 | 1987.0 |
| cmp/sort10/bubble | 45.1 | 37.8 | 43.5 | 36.8 | 37.2 | 1624.1 |
| cmp/sort10/selection | 49.3 | 37.5 | 27.5 | 8.47 | 8.32 | 700.2 |
| cmp/sort10/insertion | 7.54 | 8.93 | 8.00 | 8.17 | 7.40 | 757.3 |
| cmp/sort10/shell | 91.7 | 87.1 | 92.7 | 78.4 | 79.1 | 3142.3 |
| cmp/sort10/comb | 78.8 | 75.5 | 78.4 | 66.5 | 66.2 | 3304.6 |
| cmp/sort10/quick | 50.0 | 47.9 | 50.5 | 47.7 | 49.8 | 1057.5 |
| cmp/sort10/merge | 70.8 | 68.5 | 72.4 | 49.2 | 51.0 | 1797.9 |
| cmp/sort10/heap | 62.2 | 56.0 | 79.5 | 47.4 | 48.2 | 2310.1 |
| cmp/sort10/radix | 11.9 | 8.81 | 11.3 | 8.52 | 8.60 | 1258.4 |
| cmp/sort10/std-sort | 74.3 | 16.2 | 60.2 | 74.6 | 20.3 | 516.4 |
| cmp/strings/naive | 48.1 | 30.6 | 39.9 | 32.6 | 30.9 | 2660.8 |
| cmp/strings/kmp | 54.3 | 46.9 | 42.2 | 47.0 | 41.1 | 2548.2 |
| cmp/strings/rabin-karp | 39.3 | 26.6 | 31.7 | 26.3 | 26.3 | 3495.0 |
| cmp/vec/push-grow | 84.1 | 18.3 | 92.2 | 15.0 | 50.1 | 479.2 |
| cmp/vec/push-reserved | 47.7 | 17.8 | 17.3 | 14.7 | 30.6 | 468.9 |
| cmp/vec/index-sum | 112.5 | 52.1 | 99.8 | 51.9 | 53.6 | 9151.3 |
| cmp/vec/pop-all | 110.6 | 84.6 | 150.8 | 83.7 | 87.0 | 11704.8 |
| cmp/vec/reverse | 83.1 | 39.1 | 43.2 | 40.7 | 40.0 | 2405.2 |
| cmp/vec/clone | 230.2 | 43.0 | 87.6 | 42.6 | 43.9 | 2788.4 |
| cmp/vec/struct-vec | 40.6 | 14.0 | 49.6 | 8.79 | 23.3 | 1766.4 |
| cmp/vec/insert-front | 68.4 | 55.8 | 53.1 | 55.4 | 55.5 | 148.3 |
| cmp/vec/string-build | 105.5 | 31.6 | 119.7 | 29.4 | 126.5 | 1181.7 |

## Case process peak memory (MiB)

| case | xl | rs | go | c | cpp | py |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| cmp/dp/lcs | 1.6 | 1.8 | 4.3 | 1.6 | 1.6 | 13.6 |
| cmp/dp/levenshtein | 1.6 | 1.8 | 4.3 | 1.6 | 1.6 | 13.7 |
| cmp/dp/knapsack | 1.8 | 1.9 | 4.4 | 1.8 | 1.7 | 14.2 |
| cmp/fileio/write-seq | 1.7 | 1.8 | 4.5 | 1.6 | 1.6 | 14.7 |
| cmp/fileio/read-seq | 1.7 | 1.8 | 4.5 | 1.6 | 1.6 | 14.6 |
| cmp/fileio/small-files | 1.7 | 1.9 | 4.8 | 1.6 | 1.6 | 14.7 |
| cmp/fileio/small-writes | 1.7 | 1.8 | 4.3 | 1.6 | 1.6 | 14.5 |
| cmp/fileio/lines | 16.9 | 17.1 | 20.2 | 16.9 | 16.9 | 92.9 |
| cmp/graph/bfs-grid | 20.9 | 19.4 | 23.9 | 19.2 | 21.0 | 141.5 |
| cmp/graph/dijkstra | 27.0 | 25.7 | 28.0 | 25.5 | 26.8 | 221.2 |
| cmp/graph/union-find | 9.3 | 9.4 | 12.4 | 9.3 | 9.3 | 59.8 |
| cmp/hash/fnv1a | 17.6 | 17.8 | 20.8 | 17.6 | 17.6 | 47.8 |
| cmp/hash/crc32 | 17.6 | 17.8 | 20.8 | 17.6 | 17.6 | 47.9 |
| cmp/hash/adler32 | 17.6 | 17.8 | 20.9 | 17.6 | 17.6 | 47.9 |
| cmp/hash/djb2 | 17.6 | 17.8 | 20.8 | 17.6 | 17.6 | 47.8 |
| cmp/hash/xxh64-words | 33.6 | 33.8 | 36.8 | 33.6 | 33.6 | 240.5 |
| cmp/hash/splitmix64 | 1.6 | 1.7 | 4.3 | 1.6 | 1.6 | 13.8 |
| cmp/hashmap/insert | 73.6 | 77.7 | 55.7 | 74.4 | 65.2 | 178.7 |
| cmp/hashmap/lookup-hit | 73.6 | 77.7 | 62.4 | 73.3 | 65.2 | 179.8 |
| cmp/hashmap/lookup-miss | 77.3 | 77.7 | 63.2 | 73.3 | 72.8 | 229.8 |
| cmp/hashmap/remove | 73.6 | 77.7 | 55.8 | 73.3 | 65.1 | 178.8 |
| cmp/hashmap/iterate | 73.6 | 77.7 | 55.8 | 73.3 | 65.2 | 178.9 |
| cmp/hashmap/string-keys | 119.4 | 106.3 | 83.0 | 72.7 | 60.2 | 125.7 |
| cmp/memory/memcpy | 129.6 | 129.8 | 133.1 | 129.6 | 129.6 | 144.4 |
| cmp/memory/memset | 65.6 | 65.8 | 68.8 | 65.6 | 65.6 | 208.3 |
| cmp/memory/memmove | 65.6 | 65.8 | 68.8 | 65.6 | 65.6 | 80.3 |
| cmp/memory/alloc-small | 70.3 | 101.5 | 77.0 | 70.6 | 39.9 | 200.2 |
| cmp/memory/pointer-chase | 65.6 | 65.8 | 68.9 | 65.6 | 65.6 | 80.3 |
| cmp/memory/sum-rows | 65.6 | 65.8 | 68.9 | 65.6 | 65.6 | 80.4 |
| cmp/memory/sum-cols | 65.6 | 65.8 | 68.8 | 65.6 | 65.6 | 80.4 |
| cmp/numeric/matmul-f64 | 4.9 | 3.8 | 5.9 | 3.1 | 3.3 | 21.0 |
| cmp/numeric/matmul-u64 | 4.9 | 3.8 | 5.8 | 3.1 | 3.3 | 21.9 |
| cmp/numeric/mandelbrot | 1.6 | 1.8 | 4.2 | 1.6 | 1.6 | 13.4 |
| cmp/primes/sieve | 20.7 | 20.8 | 23.9 | 20.7 | 20.7 | 32.5 |
| cmp/primes/miller-rabin | 1.6 | 1.8 | 4.3 | 1.6 | 1.6 | 13.4 |
| cmp/primes/gcd | 1.6 | 1.8 | 4.4 | 1.6 | 1.6 | 13.5 |
| cmp/search/binary-search | 9.6 | 9.7 | 12.9 | 9.6 | 9.6 | 55.6 |
| cmp/search/open-addressing | 33.6 | 33.8 | 37.0 | 33.6 | 33.6 | 124.7 |
| cmp/sort10/bubble | 1.7 | 1.9 | 4.4 | 1.7 | 1.7 | 14.5 |
| cmp/sort10/selection | 1.7 | 1.9 | 4.5 | 1.7 | 1.7 | 14.4 |
| cmp/sort10/insertion | 1.7 | 1.9 | 4.4 | 1.7 | 1.7 | 14.5 |
| cmp/sort10/shell | 9.3 | 9.4 | 12.5 | 9.2 | 9.2 | 54.3 |
| cmp/sort10/comb | 9.3 | 9.4 | 12.5 | 9.2 | 9.2 | 54.5 |
| cmp/sort10/quick | 9.3 | 9.4 | 12.5 | 9.2 | 9.2 | 54.3 |
| cmp/sort10/merge | 16.9 | 17.1 | 20.3 | 16.9 | 16.9 | 93.9 |
| cmp/sort10/heap | 9.3 | 9.4 | 12.5 | 9.2 | 9.2 | 54.3 |
| cmp/sort10/radix | 16.9 | 17.1 | 20.3 | 16.9 | 16.9 | 92.6 |
| cmp/sort10/std-sort | 16.9 | 17.1 | 12.5 | 9.2 | 9.2 | 58.3 |
| cmp/strings/naive | 9.6 | 9.8 | 12.9 | 9.6 | 9.6 | 23.5 |
| cmp/strings/kmp | 9.6 | 9.8 | 12.8 | 9.6 | 9.6 | 23.6 |
| cmp/strings/rabin-karp | 9.6 | 9.8 | 12.8 | 9.6 | 9.6 | 23.5 |
| cmp/vec/push-grow | 273.8 | 156.5 | 458.0 | 156.3 | 410.3 | 781.7 |
| cmp/vec/push-reserved | 154.2 | 154.4 | 157.5 | 154.2 | 154.2 | 779.7 |
| cmp/vec/index-sum | 154.2 | 154.4 | 157.5 | 154.2 | 154.2 | 1088.1 |
| cmp/vec/pop-all | 306.8 | 307.0 | 310.4 | 306.8 | 306.8 | 321.5 |
| cmp/vec/reverse | 77.9 | 78.1 | 81.2 | 77.9 | 77.9 | 552.2 |
| cmp/vec/clone | 154.2 | 154.4 | 234.4 | 154.2 | 154.2 | 704.9 |
| cmp/vec/struct-vec | 145.8 | 80.2 | 206.2 | 80.0 | 206.0 | 820.3 |
| cmp/vec/insert-front | 2.1 | 2.1 | 5.5 | 1.9 | 2.1 | 15.5 |
| cmp/vec/string-build | 76.7 | 56.3 | 211.1 | 56.1 | 150.2 | 68.9 |
