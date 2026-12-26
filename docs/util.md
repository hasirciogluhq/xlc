# The compiler's own library: src/util

The compiler keeps its own fast data structures and algorithms in src/util rather than using
the stdlib's general ones. Each is built for the keys a compiler has: dense ids, small integers,
short names, and sets over a known universe. None depends on a library type of the programs
xlc translates. Every one is deterministic: the same input gives the same layout, the same
iteration order and the same output on every run, OS and CPU.

```
src/util/bits/bits.xl              bit operations on words, byte search in a word (SWAR)
src/util/bits/arith.xl             integer operations at a width, for every place that computes a constant
src/util/bits/divmagic.xl          division by a constant: magic numbers, modular inverse
src/util/hash/mix.xl               hashes of integers and bytes
src/util/hash/sha256.xl            SHA-256 of one buffer, for the page hashes of a code signature
src/util/collections/swiss.xl      the Swiss table core: control bytes and probing
src/util/collections/idmap.xl      IdIndex, IdMap<V>: tables keyed by u64
src/util/collections/textmap.xl    TextIndex, TextMap<V>: tables keyed by text
src/util/collections/bitset.xl     BitSet, BitIter, BitMatrix: dense sets of ids
src/util/collections/sparse.xl     SparseSet, IdQueue, Worklist
src/util/collections/unionfind.xl  UnionFind
src/util/collections/stable.xl     StableVec<T>: a list whose elements never move, appends locked
src/util/algo/sort.xl              radix sorts, argsorts, sort by key, binary search
src/util/algo/graph.xl             Csr, DFS orders, dominators, DomTree, SCC
src/util/bytes/bytebuf.xl          ByteBuf: binary and text output, LEB128
src/util/float/decimal.xl          Eisel-Lemire: decimal to f64, nearest, ties to even
src/util/float/convert.xl          integers to floats and back, as the CPU of a program does it
src/util/float/pow5.xl             the 128-bit powers of five Eisel-Lemire multiplies by
src/util/parallel.xl               parallelFor: work spread over threads, `-j N`
src/util/path.xl                   the directory, file name and stem of a path; joining two parts
src/util/slip.xl                   oneSlip: two names one typing slip apart, for "did you mean"
src/util/progress.xl               `--progress`: what the compiler is doing (docs/progress.md)
src/util/phaselock.xl              the lock of a parallel lowering phase: shared jobs, one writer
src/util/alloc.xl                  the compiler's allocator: per-thread free lists over the std heap
src/util/region.xl                 memory given back all at once, for a process that compiles again and again
src/util/thread.xl                 one thread: start and join
```

parallel.xl runs `body(ctx, i)` for every index on up to `-j` threads (default: one per
logical CPU), the calling thread included, each with an 8 MiB stack. Indices are taken from a
shared counter, so a body writes only the slot of its own index and the caller joins the slots
in index order: the output is the same for every thread count. `parallelWorkers` also names
the worker of each call, for state a worker owns (the optimizer's contexts). Used for: decoding
the stored ASTs of the units' modules (session/compilation.xl `predecode`), the first parse of
the source files (session/compilation.xl `prefetch`: the import graph a wave at a time, the
files read in wave order on the calling thread, each parse with a diagnostic engine of its
own; a module whose text names no imported macro keeps that parse), the per-body
passes of the optimizer (mir/opt/index.xl `Crew`: each worker has its own type layouts), the
inliner a level of the call graph at a time (mir/opt/inline.xl), the MIR of each body
(mir/builder/module.xl), the static analyses of each body (analysis/analysis.xl: each body's
findings in a list of its own, merged in body order), the HIR lowering of each module
(session/program.xl, under phaselock.xl; docs/parallel-hir.md), and the code generators
(docs/codegen.md, "Threads"). The Sym interner (sym.xl) is split in 64 shards by hash, each with
its own spin lock.

alloc.xl is installed first thing in `main`: the std heap takes one spin lock per call, and on
it eight threads ran the optimizer slower than one. A thread frees a block onto its own list of
its size class and takes the next block from there; only an empty list goes to the heap. An
empty list of a class up to 4 KiB takes a 64 KiB chunk from the heap and cuts it into blocks, so
the heap's lock is taken once per chunk (HIR lowering on 4 threads ran 30% faster). A slot's
lists take 192 bytes, so two threads never write one cache line. Blocks keep the heap's
header, so both free each other's. A worker is told apart by its thread id on
macOS (`pthread_self`) and Windows, by its stack on Linux. The `-O3` self-build's optimizer
takes 0.7 s on 8 threads instead of 2.1 s on one (macOS arm64, 2026-12-11).

region.xl serves `--serve` (docs/serve.md), whose process compiles many times while a compilation frees
little. Between `beginRegion` and `endRegion` alloc.xl takes every block from the region; the blocks carry
a mark in their header, so one made outside may be freed inside. What must stay is made during a pause.
A `Sym` of a region is gone with it: `forgetSyms` starts a new table at both ends.

A panic in a body of `parallelFor` ends the process, with the stack of its thread. After `guardPanics` it is
raised again on the calling thread once all workers have stopped; a job that waits for the phase lock of the
one that panicked leaves too.

Tests: test/unit/util_*.test.xl. Each checks a structure against a plain model (a list searched
by a loop, a bit loop, the data-flow equations of dominance) over random input. Comparison with
Rust and Go: bench/util (docs/bench.md).

```
X=$(bun tools/harness/main.ts xlc)
bun tools/harness/main.ts unit $X util_
bun tools/harness/main.ts bench compare util/ --xlc $X -n 7 --warmup 1 --build-runs 1
```

## Rules for code here

- A loop that must be fast runs in a function that holds no value with a destructor (`Vec`,
  `String`, a class with `drop`). xlc keeps every value of a function that holds one in a stack
  slot, and every step of the loop becomes a load and a store. A function that returns a `Vec`
  makes it, then hands its buffer to a worker that holds only raw pointers (graph.xl, sort.xl).
- A per-element call in a hot loop is a real call: xlc 1.0.0-rc.13 does not inline methods such
  as BitIter.next. A hot walk takes elements in batches (`BitIter.fill`) or reads the dense
  arrays directly (`keysData`, `valuesData`).
- Scratch memory comes from `allocate` and is freed in the same function. A DFS stack never holds
  a node twice, so n words are always enough and no worker grows a buffer.
- There is no wide multiply and no count-zeros instruction in the language. bits.xl gives them
  in plain operations (SWAR popcount, de Bruijn ctz, 128-bit product from 32-bit halves). A hot
  path avoids the 128-bit product: the byte hash uses only 64-bit multiplies.

## Hashes (hash/mix.xl)

- `hashU64(x)`: `h = (x ^ x >> 32) * K; h ^ h >> 29`. One multiply. Every step is invertible, so
  two keys never share a hash. The first shift folds the high half into the product's top bits
  (the tag), the last folds the top into the low bits (the slot). FxHash (multiply and rotate)
  does not do this: a Swiss table takes its 7-bit tag from the top bits, and a weak top makes
  every tag equal and every probe a key compare (Mozilla bug 2062315, rust-lang/rust #135477).
- `hashBytes(p, n)`, `hashStr(s)`: up to 16 bytes, two loads that may overlap (wyhash style: the
  first and last 8 or 4 bytes; for 1 to 3 bytes the first, middle and last) and three 64-bit
  multiplies with shift-xors between them (the murmur3 fmix64 avalanche). Longer input folds
  16-byte blocks into two lanes. rapidhash (src/util/rapidhash.xl) needs a 128-bit product,
  which costs four multiplies and a carry chain here; a profile of a text lookup showed it as two
  thirds of the time. Not for keys an attacker chooses.
- `hashPair`, `hashCombine`: for compound keys.

## Tables (collections/swiss.xl, idmap.xl, textmap.xl)

The design is hashbrown's portable back end (the Swiss table of Abseil, also Go 1.24's map)
under a dense entry array (the index-map design of ankerl::unordered_dense and Rust's indexmap):

- Control bytes: EMPTY 0xFF, DELETED 0x80, full = the top 7 bits of the hash. A group is 8
  control bytes read as one u64. `matchTag`: `c = g ^ tag * 0x01..01; (c - 0x01..01) & ~c &
  0x80..80` (may flag a byte above a true match; the key compare decides). `matchEmpty`: `g &
  (g << 1) & 0x80..80`. `matchFree`: `g & 0x80..80`.
- Groups are unaligned: a probe reads the 8 bytes at any slot. The first 8 control bytes are
  mirrored after the last, so a read near the end needs no wrap. Triangular probing: the stride
  grows by 8 each step, which visits every group of a power-of-two table.
- Load at most 7/8. Erase writes EMPTY when no probe can have passed the slot (fewer than 8 full
  or deleted bytes around it, hashbrown's rule) and DELETED otherwise; an insert reuses DELETED.
- A slot holds a u32 entry id; the entries (keys, values, hashes) are dense arrays in insertion
  order. Iteration walks those arrays: no control byte is read and the order does not depend on
  the hash. `swapRemove` moves the last entry into the hole, so ids stay dense; it is the only
  operation that changes an id.

`IdIndex` / `IdMap<V>` (u64 keys): `id`, `add`, `find`, `get`, `put`, `entry`, `take`,
`swapRemove`, `keysData`, `valuesData`, `reserve`, `clear` (keeps capacity). A rebuild reinserts
from the stored keys.

`TextIndex` / `TextMap<V>` (str keys): the same API by text. Each distinct text is copied once
into a byte arena as a record (id, length, bytes). A slot holds the record's offset, not the id,
so a lookup reads the control bytes, the slot and one record, which holds the length to check and
the bytes to compare, then the value. `textAt(id)` gives a view into the arena, valid until the
next add. A rebuild reinserts from the stored hashes and hashes no text again. A removed text's
bytes stay in the arena until `clear`.

Costs of the dense design: a removal probes twice (the removed key, then the moved entry's slot)
where a plain Swiss table probes once; a lookup that returns a value reads the value array after
the slot.

## Sets (collections/bitset.xl, sparse.xl, unionfind.xl)

- `BitSet`: dense u64 words. `insert`, `remove`, `contains` return or test one bit. The set
  operations (`unionWith`, `intersectWith`, `subtract`, `copyFrom`) return whether the set
  changed, and `transfer(gen, out, kill)` computes `gen | (out & ~kill)` in one pass, the step of
  a backward data-flow pass. `iter()` gives a `BitIter`: `next()` per member, or `fill(out,
  room)` that writes a batch of up to `room` members with one call (a whole word at a time while 64 slots
  remain); 0 only at the end. rustc keeps
  dense bit sets for domains up to 2048 bits and chunks above (MixedBitSet, PR 133891); the
  domains of a compiler pass (locals, blocks) fit dense words.
- `BitMatrix`: one BitSet per row in one allocation (liveness per block, interference).
- `SparseSet` (Briggs and Torczon): `dense` and `sparse` arrays over a universe; insert, remove
  and contains in O(1) and `clear` in O(1), for a scratch set filled and cleared once per block
  or per instruction.
- `IdQueue`: a ring buffer of ids. `Worklist`: an IdQueue and a BitSet, so an id is queued at
  most once.
- `UnionFind`: path halving and union by size, ties to the lower id, so the representative is
  deterministic.

## Sorting (algo/sort.xl)

- `sortU64`, `sortI64`, `sortPairs`, `argsortU64`: a stable LSD radix sort, 8-bit digits. One pass
  counts all 8 bytes of every key; a byte whose count shows one bucket with all n keys is skipped,
  so ids below 65536 cost two moves and 32-bit values four. Below 48 keys an insertion sort.
- `sortU32`: the same on 4 bytes, in place, with n * 4 bytes of scratch.
- `argsortTexts`: by the next 8 bytes of each text as one big-endian u64 on the radix sort, then
  only the runs still tied go 8 bytes deeper. Names that differ early cost one round.
- `sortByKey<T>(v, key)`: calls `key` once per element, then the radix argsort and one move of
  every element. `permute<T>` moves elements bitwise.
- `sortByKeys2<T>(v, hi, lo)`: a key wider than 64 bits (a file, then a line and a column) as two
  radix sorts, the minor key first.
- `sortUsize`; `sortIdsByKey(ids, keys)` and `sortIndicesByKey` (usize ids): a list of ids, all or
  a part of them, by `keys[id]`.
- Text: `sortByText<T>(v, text)` for elements that hold a name, `sortTexts` (views),
  `sortStrings` and `argsortStrings` (owned names), `sortIdsByText` and `sortIdsByString` (a list
  of ids by the names they stand for). All run `argsortTexts` on an array of (pointer, length)
  made once per sort, read by index with no call.
- `sortBy<T>(v, cmp)`, `argsortBy`, `sortIdsBy`: a stable merge sort by a compare function, for
  an order no key gives. It sorts 4-byte ids over insertion-sorted runs of 16 and moves the
  elements once at the end. Input in order costs n - 1 compares, strictly falling input is
  reversed, and two runs already in order are copied without a compare per id. Every compare is
  a call through a function pointer, which xlc does not inline: on random records it is about 5
  times slower than Rust's `sort_by` and faster than Go's `SortStableFunc`, so a key sort is used
  wherever a key exists. Merging the elements themselves (16 bytes) and a merge step with
  selects for its branch were measured and were not faster.
- `sortByKeyThen<T>(v, key, cmp)`: the radix sort by `key`, then `cmp` only inside each run of
  equal keys: a position packed in a u64 first, a code or a message after it.
- `lowerBound` (branch-free halving), `dedupSorted`.
- Every sort is stable and none clones or drops an element.

Which sort for which job in the compiler:

```
ids, addresses, offsets, line numbers          sortU64, sortU32, sortI64, sortUsize
indices by an address table                    sortIdsByKey, sortIndicesByKey
records by file, line and column               sortByKey (packed), sortByKeys2
records by a position, then by texts           sortByKeyThen
name entries (a borrowed name and an index)    sortByText
owned names, parallel lists                    argsortStrings, then permute on each list
section or symbol ids by name                  sortIdsByString, sortIdsByText
any other order                                sortBy, argsortBy, sortIdsBy
```

## Graphs (algo/graph.xl)

`Csr` keeps all successors in one array. `postorder`, `reversePostorder`, `reachable` and `scc`
(Tarjan, components in reverse topological order) are iterative. `dominators` is Semi-NCA, the
algorithm of LLVM's GenericDomTree; LLVM's notes call it usually a little faster than simple
Lengauer-Tarjan. `domTree` adds DFS entry and exit numbers, so `dominates(a, b)` is two compares,
and `common(a, b)` climbs by depth.

## Bits and bytes (bits/, bytes/)

- bits.xl: popcount (SWAR), ctz (de Bruijn multiply and a 64-byte table), clz (smear and
  popcount), log2, powers of two, rotations, byte swaps, sign extension, alignment, the 128-bit
  product, and byte search in a word (`zeroBytes` exact, `findByte`, `bytesEqual`, `bytesCompare`
  by the byte swap of the first differing word, `prefixKey`).
- divmagic.xl: magic numbers for division by a constant (Granlund-Montgomery 1994; Warren,
  Hacker's Delight), unsigned and signed for 8 to 64 bits, and the modular inverse for
  divisibility tests (Lemire, Kaser and Kurz 2019). For the optimizer's strength reduction.
- ByteBuf: little- and big-endian stores, patches, ULEB128 and SLEB128, decimal with a two-digit
  table, hex. For object files and text output.

## Measurements

`bench compare util/` on an Apple M-series Mac (macOS arm64), xlc 1.0.0-rc.13 at `-O3`, rustc
1.100.1 at `-C opt-level=3`, Go 1.27.3; the median of 7 runs. Time in ms; RAM is how much the
case raised the peak resident memory, in MiB. Rust's HashMap and HashSet use SipHash-1-3
(foldhash reports SipHash at about 8.5 ns per u64 lookup on an Apple M2 against 1.8 ns for
foldhash), and Go's map uses AES hashing on CPUs that have it. Rust's sort_unstable is ipnsort.
Other builds shared the machine: a single number can move by 20 percent.

```
case                    xl ms   rs ms   go ms   xl RAM  rs RAM  go RAM
intmap/insert            38.4    35.7    50.3    47.8    68.3    43.0
intmap/lookup-hit        26.9    70.8    75.5     0.0     0.0     0.0
intmap/lookup-miss       25.8    25.8    63.1     0.0     0.0     0.0
intmap/remove            20.0    19.0    31.1     0.0     0.0     0.0
intmap/iterate           40.5    44.1   146.8     0.0     0.0     0.0
intmap/dense-ids         66.9   114.8   132.6    47.7    68.3    42.9
sets/insert-contains     25.8   127.0   130.8     0.0    10.2    13.6
sets/iterate              8.7     5.9    23.3     0.0     0.0     0.0
sets/union                2.3    17.8    28.0     0.0     0.4     3.4
sets/scratch             47.3    92.6    85.9     0.0     0.0     0.0
sort/u64-random          10.1    11.4    62.5     7.7     0.0     0.0
sort/u64-small            7.2     9.4    52.3     7.7     0.0     0.0
sort/u32-random           7.0    10.2    62.0     3.8     0.0     0.0
sort/argsort-ties        12.5    10.3   177.0    23.0     7.7     3.9
sort/argsort-names       12.7    19.4    54.3     4.7     1.5     0.8
textmap/insert           27.2    40.2   108.8    41.1    74.0    34.6
textmap/lookup-hit       83.8    99.7    79.4     0.0     0.0     0.0
textmap/lookup-miss      25.2    24.9    39.9     0.0     0.0     0.0
textmap/intern           57.9    66.8    30.4     3.9     5.0     3.4
```

- The radix sorts are out of place: they take n * 8 bytes of scratch (n * 4 for u32), where
  Rust's and Go's sorts work in place. argsortU64 also copies the keys.
- sets/iterate walks with `BitIter.fill`, one call per batch; `next` costs one call per member.
- Go interns short strings faster: its map keeps the string header and the 8 control bytes of a
  group in one cache line, and hashes with AES instructions.

## Sources

- hashbrown, src/control/group/generic.rs: the portable group operations.
- go.dev/blog/swisstable: Go 1.24's map, 8-slot groups with a 64-bit control word.
- martin.ankerl.com/2022/08/27/hashmap-bench-01/: 29 maps; dense index maps iterate fastest.
- github.com/orlp/foldhash: hash speed and quality on u64 keys, Xeon 8481C and Apple M2.
- Mozilla bug 2062315; rust-lang/rust #135477: top-bit tags and weak hashes.
- github.com/Voultar/sort-research-rs (ipnsort introduction): std sort_unstable.
- rustc PR 133891 and 142471: dense and chunked bit sets.
- llvm/Support/GenericDomTreeConstruction.h: Semi-NCA.
- ridiculousfish.com, "Benchmarking libdivide on M1 and AVX-512": division by constants.
- arXiv 1902.01961 (Lemire, Kaser, Kurz): faster remainder and divisibility by constants.
