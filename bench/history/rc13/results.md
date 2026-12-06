| program | xl build ms | rs build ms | go build ms | xl binary KiB | rs binary KiB | go binary KiB | xl stripped KiB | rs stripped KiB | go stripped KiB |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| cmp/dp | 542.3 | 142.0 | 116.4 | 190 | 480 | 2374 | 178 | 352 | 2276 |
| cmp/fileio | 569.7 | 217.1 | 109.1 | 190 | 483 | 2407 | 178 | 352 | 2309 |
| cmp/graph | 522.1 | 177.5 | 112.8 | 207 | 481 | 2374 | 194 | 352 | 2276 |
| cmp/hash | 563.1 | 163.1 | 101.6 | 190 | 480 | 2374 | 178 | 352 | 2276 |
| cmp/hashmap | 522.4 | 202.9 | 99.7 | 208 | 502 | 2374 | 194 | 368 | 2277 |
| cmp/memory | 516.1 | 197.2 | 101.3 | 190 | 481 | 2374 | 178 | 352 | 2276 |
| cmp/numeric | 564.0 | 155.5 | 125.7 | 190 | 480 | 2374 | 178 | 352 | 2276 |
| cmp/primes | 525.6 | 159.1 | 97.4 | 190 | 480 | 2374 | 178 | 352 | 2276 |
| cmp/search | 533.3 | 131.3 | 99.1 | 190 | 480 | 2374 | 178 | 352 | 2276 |
| cmp/sort10 | 531.4 | 294.7 | 108.1 | 207 | 481 | 2408 | 194 | 352 | 2309 |
| cmp/strings | 520.7 | 176.3 | 124.3 | 190 | 480 | 2374 | 178 | 352 | 2276 |
| cmp/vec | 577.8 | 213.2 | 114.7 | 207 | 481 | 2374 | 194 | 352 | 2276 |

| case | xl ms | rs ms | go ms | xl / rs | xl / go | checksum |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| cmp/dp/lcs | 92.3 | 43.6 | 36.4 | 2.12x | 2.53x | same |
| cmp/dp/levenshtein | 91.5 | 13.6 | 23.8 | 6.72x | 3.85x | same |
| cmp/dp/knapsack | 40.2 | 8.35 | 10.5 | 4.81x | 3.82x | same |
| cmp/fileio/write-seq | 36.6 | 31.0 | 30.2 | 1.18x | 1.21x | same |
| cmp/fileio/read-seq | 26.1 | 29.4 | 27.9 | 0.89x | 0.93x | same |
| cmp/fileio/small-files | 175.4 | 175.3 | 214.7 | 1.00x | 0.82x | same |
| cmp/fileio/small-writes | 180.2 | 175.9 | 165.0 | 1.02x | 1.09x | same |
| cmp/fileio/lines | 71.9 | 61.3 | 45.5 | 1.17x | 1.58x | same |
| cmp/graph/bfs-grid | 37.9 | 14.4 | 16.1 | 2.63x | 2.36x | same |
| cmp/graph/dijkstra | 37.5 | 19.5 | 44.6 | 1.92x | 0.84x | same |
| cmp/graph/union-find | 62.7 | 19.5 | 26.5 | 3.21x | 2.37x | same |
| cmp/hash/fnv1a | 62.5 | 33.3 | 33.4 | 1.88x | 1.87x | same |
| cmp/hash/crc32 | 117.1 | 70.5 | 74.9 | 1.66x | 1.56x | same |
| cmp/hash/adler32 | 181.1 | 67.3 | 82.8 | 2.69x | 2.19x | same |
| cmp/hash/djb2 | 48.2 | 24.9 | 24.9 | 1.93x | 1.94x | same |
| cmp/hash/xxh64-words | 18.6 | 15.7 | 15.8 | 1.18x | 1.18x | same |
| cmp/hash/splitmix64 | 75.4 | 14.4 | 26.4 | 5.23x | 2.86x | same |
| cmp/hashmap/insert | 167.1 | 49.7 | 43.8 | 3.36x | 3.81x | same |
| cmp/hashmap/lookup-hit | 420.3 | 62.8 | 79.6 | 6.69x | 5.28x | same |
| cmp/hashmap/lookup-miss | 260.8 | 20.4 | 66.8 | 12.76x | 3.90x | same |
| cmp/hashmap/remove | 103.4 | 28.6 | 30.3 | 3.61x | 3.41x | same |
| cmp/hashmap/iterate | 247.3 | 43.4 | 137.0 | 5.70x | 1.81x | same |
| cmp/hashmap/string-keys | 247.1 | 69.9 | 53.1 | 3.54x | 4.65x | same |
| cmp/memory/memcpy | 75.4 | 44.2 | 36.7 | 1.71x | 2.06x | same |
| cmp/memory/memset | 43.8 | 22.8 | 347.7 | 1.92x | 0.13x | same |
| cmp/memory/memmove | 357.6 | 36.2 | 40.5 | 9.88x | 8.83x | same |
| cmp/memory/alloc-small | 55.2 | 85.3 | 40.1 | 0.65x | 1.37x | same |
| cmp/memory/pointer-chase | 311.5 | 325.7 | 361.3 | 0.96x | 0.86x | same |
| cmp/memory/sum-rows | 86.1 | 19.1 | 86.2 | 4.50x | 1.00x | same |
| cmp/memory/sum-cols | 54.1 | 51.9 | 55.4 | 1.04x | 0.98x | same |
| cmp/numeric/matmul-f64 | 43.4 | 2.72 | 7.13 | 15.94x | 6.08x | same |
| cmp/numeric/matmul-u64 | 43.7 | 5.72 | 8.05 | 7.65x | 5.43x | same |
| cmp/numeric/mandelbrot | 46.0 | 34.1 | 34.0 | 1.35x | 1.35x | same |
| cmp/primes/sieve | 226.2 | 34.1 | 62.7 | 6.64x | 3.61x | same |
| cmp/primes/miller-rabin | 52.2 | 43.8 | 52.8 | 1.19x | 0.99x | same |
| cmp/primes/gcd | 180.0 | 166.1 | 168.5 | 1.08x | 1.07x | same |
| cmp/search/binary-search | 464.8 | 114.2 | 279.0 | 4.07x | 1.67x | same |
| cmp/search/open-addressing | 97.5 | 49.9 | 51.6 | 1.95x | 1.89x | same |
| cmp/sort10/bubble | 78.1 | 39.8 | 48.7 | 1.96x | 1.60x | same |
| cmp/sort10/selection | 114.0 | 37.5 | 26.9 | 3.04x | 4.23x | same |
| cmp/sort10/insertion | 55.3 | 7.90 | 6.64 | 7.01x | 8.33x | same |
| cmp/sort10/shell | 217.6 | 86.3 | 92.0 | 2.52x | 2.36x | same |
| cmp/sort10/comb | 193.9 | 76.1 | 76.2 | 2.55x | 2.55x | same |
| cmp/sort10/quick | 53.1 | 45.2 | 47.7 | 1.17x | 1.11x | same |
| cmp/sort10/merge | 93.3 | 66.5 | 68.0 | 1.40x | 1.37x | same |
| cmp/sort10/heap | 98.1 | 57.3 | 80.9 | 1.71x | 1.21x | same |
| cmp/sort10/radix | 21.8 | 3.93 | 4.16 | 5.53x | 5.23x | same |
| cmp/sort10/std-sort | 129.2 | 13.2 | 56.8 | 9.80x | 2.28x | same |
| cmp/strings/naive | 46.5 | 19.8 | 22.4 | 2.35x | 2.07x | same |
| cmp/strings/kmp | 41.2 | 35.7 | 24.4 | 1.15x | 1.69x | same |
| cmp/strings/rabin-karp | 15.1 | 14.1 | 13.2 | 1.07x | 1.15x | same |
| cmp/vec/push-grow | 126.5 | 17.8 | 63.7 | 7.10x | 1.99x | same |
| cmp/vec/push-reserved | 84.6 | 17.8 | 16.3 | 4.77x | 5.20x | same |
| cmp/vec/index-sum | 227.3 | 16.3 | 32.0 | 13.94x | 7.10x | same |
| cmp/vec/pop-all | 94.3 | 9.87 | 16.5 | 9.55x | 5.70x | same |
| cmp/vec/reverse | 70.7 | 22.7 | 23.4 | 3.12x | 3.02x | same |
| cmp/vec/clone | 351.4 | 24.6 | 29.6 | 14.28x | 11.86x | same |
| cmp/vec/struct-vec | 57.1 | 13.5 | 29.9 | 4.22x | 1.91x | same |
| cmp/vec/insert-front | 198.1 | 55.9 | 54.2 | 3.55x | 3.66x | same |
| cmp/vec/string-build | 219.6 | 32.3 | 75.8 | 6.80x | 2.90x | same |

| case | xl wall ms | rs wall ms | go wall ms | xl cpu ms | rs cpu ms | go cpu ms | xl peak MiB | rs peak MiB | go peak MiB |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| cmp/dp/lcs | 94.2 | 46.1 | 39.8 | 93.4 | 43.9 | 38.6 | 1.6 | 1.8 | 4.3 |
| cmp/dp/levenshtein | 93.6 | 16.0 | 26.2 | 92.8 | 15.0 | 25.8 | 1.6 | 1.7 | 4.3 |
| cmp/dp/knapsack | 42.0 | 10.5 | 12.9 | 41.3 | 9.71 | 12.5 | 1.7 | 1.9 | 4.4 |
| cmp/fileio/write-seq | 40.4 | 35.3 | 35.2 | 26.1 | 25.9 | 28.6 | 1.6 | 1.8 | 4.3 |
| cmp/fileio/read-seq | 58.8 | 63.8 | 62.2 | 51.3 | 55.8 | 55.3 | 1.6 | 1.8 | 4.4 |
| cmp/fileio/small-files | 177.4 | 178.3 | 218.2 | 172.5 | 175.6 | 201.7 | 1.6 | 1.8 | 4.7 |
| cmp/fileio/small-writes | 183.4 | 179.1 | 169.0 | 174.2 | 170.8 | 167.0 | 1.6 | 1.8 | 4.3 |
| cmp/fileio/lines | 80.8 | 68.4 | 54.8 | 79.1 | 65.9 | 53.5 | 16.9 | 17.1 | 20.1 |
| cmp/graph/bfs-grid | 84.4 | 20.8 | 28.1 | 83.5 | 20.0 | 27.5 | 20.9 | 19.4 | 22.4 |
| cmp/graph/dijkstra | 87.6 | 29.2 | 60.7 | 86.7 | 28.3 | 58.6 | 26.9 | 25.7 | 28.1 |
| cmp/graph/union-find | 74.8 | 22.1 | 30.7 | 73.9 | 21.3 | 29.5 | 9.2 | 9.4 | 12.4 |
| cmp/hash/fnv1a | 250.3 | 61.0 | 70.4 | 236.8 | 60.3 | 69.9 | 17.6 | 17.7 | 20.8 |
| cmp/hash/crc32 | 285.7 | 98.6 | 111.7 | 284.6 | 97.8 | 111.3 | 17.6 | 17.7 | 20.9 |
| cmp/hash/adler32 | 348.4 | 94.8 | 134.0 | 346.7 | 94.1 | 133.5 | 17.6 | 17.7 | 20.8 |
| cmp/hash/djb2 | 216.5 | 53.0 | 76.0 | 215.6 | 52.2 | 75.7 | 17.6 | 17.7 | 20.8 |
| cmp/hash/xxh64-words | 61.2 | 25.3 | 29.6 | 60.6 | 24.5 | 29.2 | 33.6 | 33.7 | 36.8 |
| cmp/hash/splitmix64 | 77.4 | 15.9 | 28.3 | 76.5 | 15.4 | 28.0 | 1.5 | 1.7 | 4.3 |
| cmp/hashmap/insert | 184.5 | 54.5 | 49.9 | 183.4 | 52.9 | 49.8 | 73.5 | 77.7 | 56.5 |
| cmp/hashmap/lookup-hit | 608.6 | 114.5 | 129.1 | 604.6 | 113.2 | 129.1 | 73.6 | 77.7 | 56.7 |
| cmp/hashmap/lookup-miss | 453.7 | 73.8 | 119.9 | 452.6 | 72.3 | 120.0 | 77.2 | 77.7 | 75.2 |
| cmp/hashmap/remove | 286.4 | 79.3 | 79.7 | 285.4 | 78.1 | 79.7 | 73.6 | 77.7 | 56.3 |
| cmp/hashmap/iterate | 433.6 | 95.3 | 186.2 | 432.1 | 94.0 | 186.3 | 73.6 | 77.7 | 55.4 |
| cmp/hashmap/string-keys | 372.1 | 120.6 | 87.6 | 370.7 | 120.0 | 126.8 | 119.3 | 106.3 | 83.3 |
| cmp/memory/memcpy | 94.1 | 60.0 | 57.5 | 93.4 | 57.2 | 56.1 | 129.6 | 129.8 | 133.1 |
| cmp/memory/memset | 84.4 | 39.7 | 374.8 | 83.6 | 37.2 | 374.0 | 65.6 | 65.7 | 68.8 |
| cmp/memory/memmove | 398.5 | 52.3 | 69.3 | 397.5 | 50.9 | 65.2 | 65.6 | 65.7 | 68.9 |
| cmp/memory/alloc-small | 58.0 | 88.6 | 43.3 | 56.4 | 84.5 | 81.9 | 70.3 | 132.1 | 78.5 |
| cmp/memory/pointer-chase | 434.4 | 409.1 | 483.2 | 433.7 | 407.7 | 479.1 | 65.6 | 65.7 | 68.9 |
| cmp/memory/sum-rows | 97.0 | 26.4 | 98.0 | 94.5 | 25.0 | 96.8 | 65.6 | 65.7 | 68.9 |
| cmp/memory/sum-cols | 65.3 | 58.6 | 66.3 | 64.6 | 57.5 | 65.4 | 65.6 | 65.7 | 68.9 |
| cmp/numeric/matmul-f64 | 46.3 | 5.50 | 9.99 | 45.3 | 4.80 | 9.38 | 4.8 | 3.8 | 5.7 |
| cmp/numeric/matmul-u64 | 46.1 | 8.40 | 10.7 | 44.9 | 7.39 | 10.1 | 4.8 | 3.8 | 5.8 |
| cmp/numeric/mandelbrot | 48.0 | 36.5 | 36.9 | 45.7 | 35.2 | 35.6 | 1.5 | 1.7 | 4.2 |
| cmp/primes/sieve | 238.0 | 36.5 | 65.7 | 204.0 | 35.6 | 62.5 | 20.6 | 20.8 | 23.9 |
| cmp/primes/miller-rabin | 54.2 | 45.9 | 56.0 | 52.3 | 45.1 | 53.6 | 1.6 | 1.7 | 4.2 |
| cmp/primes/gcd | 181.9 | 168.1 | 171.1 | 179.3 | 167.3 | 170.5 | 1.6 | 1.7 | 4.2 |
| cmp/search/binary-search | 472.0 | 117.0 | 282.6 | 463.0 | 116.2 | 280.9 | 9.6 | 9.7 | 12.8 |
| cmp/search/open-addressing | 116.3 | 52.4 | 54.4 | 115.2 | 51.2 | 54.0 | 33.6 | 33.7 | 37.0 |
| cmp/sort10/bubble | 79.9 | 41.5 | 51.1 | 79.2 | 41.0 | 50.6 | 1.6 | 1.8 | 4.3 |
| cmp/sort10/selection | 115.4 | 39.2 | 29.0 | 114.9 | 38.6 | 28.5 | 1.6 | 1.8 | 4.3 |
| cmp/sort10/insertion | 56.8 | 10.0 | 8.61 | 54.8 | 9.24 | 8.23 | 1.6 | 1.8 | 4.2 |
| cmp/sort10/shell | 231.2 | 90.4 | 97.5 | 224.8 | 89.6 | 97.0 | 9.2 | 9.4 | 12.4 |
| cmp/sort10/comb | 206.4 | 80.1 | 81.3 | 204.1 | 79.3 | 80.9 | 9.2 | 9.4 | 12.4 |
| cmp/sort10/quick | 65.3 | 48.8 | 53.1 | 64.5 | 48.2 | 52.6 | 9.2 | 9.4 | 12.4 |
| cmp/sort10/merge | 116.8 | 72.4 | 76.2 | 114.9 | 71.6 | 75.7 | 16.8 | 17.1 | 20.2 |
| cmp/sort10/heap | 110.5 | 61.3 | 86.1 | 108.8 | 60.5 | 85.8 | 9.2 | 9.4 | 12.4 |
| cmp/sort10/radix | 44.6 | 9.93 | 11.6 | 43.7 | 9.21 | 11.3 | 16.9 | 17.1 | 20.2 |
| cmp/sort10/std-sort | 141.5 | 17.1 | 61.5 | 140.6 | 16.5 | 61.2 | 16.8 | 17.1 | 12.4 |
| cmp/strings/naive | 125.3 | 38.0 | 45.0 | 124.4 | 35.9 | 43.5 | 9.6 | 9.7 | 12.9 |
| cmp/strings/kmp | 120.6 | 52.0 | 47.2 | 118.8 | 50.8 | 46.1 | 9.6 | 9.7 | 12.7 |
| cmp/strings/rabin-karp | 94.7 | 30.3 | 35.3 | 93.8 | 29.0 | 34.1 | 9.6 | 9.7 | 12.7 |
| cmp/vec/push-grow | 139.8 | 21.1 | 71.0 | 139.0 | 19.1 | 114.4 | 273.7 | 156.4 | 458.1 |
| cmp/vec/push-reserved | 97.2 | 21.2 | 20.2 | 96.5 | 19.2 | 18.6 | 154.2 | 154.3 | 157.6 |
| cmp/vec/index-sum | 438.7 | 59.2 | 100.1 | 426.9 | 57.8 | 98.2 | 154.2 | 154.3 | 157.6 |
| cmp/vec/pop-all | 485.9 | 92.0 | 139.8 | 479.0 | 89.7 | 135.1 | 306.8 | 306.9 | 310.3 |
| cmp/vec/reverse | 183.6 | 45.6 | 58.3 | 175.8 | 43.9 | 57.0 | 77.9 | 78.0 | 81.2 |
| cmp/vec/clone | 464.8 | 47.4 | 65.8 | 450.4 | 45.8 | 86.4 | 154.1 | 154.4 | 234.4 |
| cmp/vec/struct-vec | 62.5 | 16.1 | 34.1 | 61.2 | 15.1 | 53.0 | 145.7 | 80.1 | 206.0 |
| cmp/vec/insert-front | 200.1 | 58.0 | 57.0 | 197.6 | 57.0 | 56.1 | 2.1 | 2.1 | 5.4 |
| cmp/vec/string-build | 222.6 | 35.1 | 79.7 | 220.3 | 33.8 | 127.7 | 76.7 | 56.3 | 116.9 |
