// bench/lib for the Rust twins: the clock and the case line of bench.xl. A program takes it with
// `#[path = "../../lib/bench/bench.rs"] mod bench; use bench::Instant;`; its `Instant::now()` then
// also records the usage the next `bench::report` prints. macOS and Linux only.
#![allow(dead_code)]

use std::time::Duration;

extern "C" {
    fn getrusage(who: i32, usage: *mut i64) -> i32;
}

/// ru_maxrss is in bytes on macOS and in KiB on Linux.
const RSS_UNIT: i64 = if cfg!(target_os = "macos") { 1 } else { 1024 };

/// struct rusage as 18 words, as bench.xl reads it.
fn usage() -> [i64; 18] {
    let mut ru = [0i64; 18];
    unsafe {
        getrusage(0, ru.as_mut_ptr());
    }
    ru
}

fn nanos(ru: &[i64; 18], at: usize) -> i64 {
    (ru[at] * 1000000 + (ru[at + 1] & 0xffffffff)) * 1000
}

/// A start: the clock and the usage of the process.
#[derive(Clone, Copy)]
pub struct Instant {
    wall: std::time::Instant,
    ru: [i64; 18],
}

impl Instant {
    pub fn now() -> Instant {
        let ru = usage();
        Instant { wall: std::time::Instant::now(), ru }
    }

    pub fn elapsed(&self) -> Duration {
        self.wall.elapsed()
    }
}

/// The case line of bench.xl's `report`, with the same fields in the same order.
pub fn report(name: &str, start: Instant, sum: u64) {
    let ns = start.wall.elapsed().as_nanos();
    let e = usage();
    let s = &start.ru;
    let user = nanos(&e, 0) - nanos(s, 0);
    let sys = nanos(&e, 2) - nanos(s, 2);
    println!(
        "case {} {} {} cpu_ns={} user_ns={} sys_ns={} rss_peak={} rss_grow={} minflt={} majflt={} nvcsw={} nivcsw={} inblock={} oublock={}",
        name,
        ns,
        sum,
        user + sys,
        user,
        sys,
        e[4] * RSS_UNIT,
        (e[4] - s[4]) * RSS_UNIT,
        e[8] - s[8],
        e[9] - s[9],
        e[16] - s[16],
        e[17] - s[17],
        e[11] - s[11],
        e[12] - s[12]
    );
}
