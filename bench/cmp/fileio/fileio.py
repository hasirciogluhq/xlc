# cmp twin of fileio.xl.
import os
import sys
from array import array

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../lib/bench"))
from bench import M64, mark_now, report, rng, selected, want

CHUNK = 65536
CHUNKS = 2048
SMALL_FILES = 2000
SMALL_SIZE = 1024
SMALL_WRITES = 100000
RECORD = 64
LINES = 2000000
FNV_START = 0xCBF29CE484222325


def create_file(path):
    return open(path, "wb", buffering=0)


def open_file(path):
    return open(path, "rb", buffering=0)


def fnv_words(h, p):
    for w in p[: len(p) - len(p) % 8].cast("Q"):
        h = (h ^ w) * 0x100000001B3 & M64
    return h


def write_all(f, p):
    done = 0
    while done < len(p):
        w = f.write(p[done:])
        if not w:
            break
        done += w
    return done


def read_full(f, p):
    got = 0
    while got < len(p):
        r = f.readinto(p[got:])
        if not r:
            break
        got += r
    return got


def chunk(first):
    """A writable view of CHUNK bytes; its slices do not copy."""
    words = array("Q", (i * 0x9E3779B97F4A7C15 & M64 for i in range(first, first + CHUNK // 8)))
    return memoryview(words).cast("B")


def write_seq(path, buf):
    total = 0
    with create_file(path) as f:
        for k in range(CHUNKS):
            buf[:8] = k.to_bytes(8, "little")
            total += write_all(f, buf)
    return total


def write_seq_case():
    path = "seq-w.tmp"
    buf = chunk(0)
    t0 = mark_now()
    total = write_seq(path, buf)
    report("write-seq", t0, total + fnv_words(FNV_START, buf))
    os.unlink(path)


def read_seq_case():
    path = "seq-r.tmp"
    buf = chunk(0)
    write_seq(path, buf)
    t0 = mark_now()
    h = FNV_START
    total = 0
    with open_file(path) as f:
        while n := read_full(f, buf):
            h = fnv_words(h, buf[:n])
            total += n
    report("read-seq", t0, h + total)
    os.unlink(path)


def small_files_case():
    buf = chunk(7)
    t0 = mark_now()
    total = 0
    for i in range(SMALL_FILES):
        with create_file(f"small-{i}.tmp") as f:
            buf[0] = i & 255
            total += write_all(f, buf[:SMALL_SIZE])
    removed = 0
    for i in range(SMALL_FILES):
        try:
            os.unlink(f"small-{i}.tmp")
            removed += 1
        except OSError:
            pass
    report("small-files", t0, total * 1000 + removed)


def small_writes_case():
    path = "writes.tmp"
    buf = chunk(11)
    t0 = mark_now()
    total = 0
    with create_file(path) as f:
        for i in range(SMALL_WRITES):
            buf[0] = i & 255
            total += write_all(f, buf[:RECORD])
    report("small-writes", t0, total + fnv_words(FNV_START, buf[:RECORD]))
    os.unlink(path)


def write_lines(path, nums, buf):
    written = 0
    used = 0
    digits = bytearray(24)
    with create_file(path) as f:
        for v in nums:
            if used + 24 > CHUNK:
                written += write_all(f, buf[:used])
                used = 0
            d = 0
            while True:
                digits[d] = 48 + v % 10
                d += 1
                v //= 10
                if v == 0:
                    break
            while d > 0:
                d -= 1
                buf[used] = digits[d]
                used += 1
            buf[used] = 10
            used += 1
        written += write_all(f, buf[:used])
    return written


def read_lines(path, buf):
    """The sum of the numbers plus how many there are."""
    total = 0
    count = 0
    cur = 0
    with open_file(path) as f:
        while n := f.readinto(buf):
            for c in buf[:n]:
                if c == 10:
                    total += cur
                    count += 1
                    cur = 0
                else:
                    cur = cur * 10 + c - 48
    return total + count


def lines_case():
    path = "lines.tmp"
    r = rng(9)
    nums = [r() % 1000000000000 for _ in range(LINES)]
    buf = memoryview(bytearray(CHUNK))
    t0 = mark_now()
    written = write_lines(path, nums, buf)
    total = read_lines(path, buf)
    report("lines", t0, total + written)
    os.unlink(path)


def main():
    sel = selected()
    if want(sel, 1):
        write_seq_case()
    if want(sel, 2):
        read_seq_case()
    if want(sel, 3):
        small_files_case()
    if want(sel, 4):
        small_writes_case()
    if want(sel, 5):
        lines_case()


if __name__ == "__main__":
    main()
