// bench twin of recursion.xl.
fn fib(n: u64) -> u64 {
    if n < 2 {
        return n;
    }
    fib(n - 1) + fib(n - 2)
}

fn ack(m: u64, n: u64) -> u64 {
    if m == 0 {
        return n + 1;
    }
    if n == 0 {
        return ack(m - 1, 1);
    }
    ack(m - 1, ack(m, n - 1))
}

fn main() {
    let n = std::hint::black_box(35u64);
    let total = fib(n) + ack(2, std::hint::black_box(3000)) + ack(3, 8);
    println!("{}", total);
}
