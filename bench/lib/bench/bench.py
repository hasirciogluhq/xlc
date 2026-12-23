# bench/lib for the Python twins: the clock, the case line of bench.xl, its Rng and its case
# selector. A twin takes it with:
#
#   import os, sys
#   sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../lib/bench"))
#   from bench import M64, mark_now, report, rng, selected, want
#
# Python integers do not wrap: a twin masks with M64 where the others wrap. macOS and Linux only.
import resource
import sys
import time

M64 = 0xFFFFFFFFFFFFFFFF


def mark_now():
    """A start: the usage of the process and the clock."""
    ru = resource.getrusage(resource.RUSAGE_SELF)
    return ru, time.perf_counter_ns()


def report(name, mark, total):
    """The case line of bench.xl's `report`, with the same fields in the same order."""
    ns = time.perf_counter_ns() - mark[1]
    e = resource.getrusage(resource.RUSAGE_SELF)
    s = mark[0]
    # ru_maxrss is in bytes on macOS and in KiB on Linux.
    unit = 1 if sys.platform == "darwin" else 1024
    user = round((e.ru_utime - s.ru_utime) * 1e6) * 1000
    system = round((e.ru_stime - s.ru_stime) * 1e6) * 1000
    print(
        f"case {name} {ns} {total & M64} cpu_ns={user + system} user_ns={user} sys_ns={system} "
        f"rss_peak={e.ru_maxrss * unit} rss_grow={(e.ru_maxrss - s.ru_maxrss) * unit} "
        f"minflt={e.ru_minflt - s.ru_minflt} majflt={e.ru_majflt - s.ru_majflt} "
        f"nvcsw={e.ru_nvcsw - s.ru_nvcsw} nivcsw={e.ru_nivcsw - s.ru_nivcsw} "
        f"inblock={e.ru_inblock - s.ru_inblock} oublock={e.ru_oublock - s.ru_oublock}",
        flush=True,
    )


def selected():
    """The case index of argv[1], 0 when there is none."""
    return int(sys.argv[1]) if len(sys.argv) > 1 else 0


def want(sel, k):
    return sel == 0 or sel == k


def rng(seed):
    """xorshift64*, the generator of bench.xl: a function that gives the next value."""
    x = seed or 0x9E3779B97F4A7C15

    def next_value():
        nonlocal x
        x ^= x >> 12
        x = (x ^ (x << 25)) & M64
        x ^= x >> 27
        return x * 0x2545F4914F6CDD1D & M64

    return next_value
