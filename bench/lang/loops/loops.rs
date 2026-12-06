// bench twin of loops.xl.
fn collatz(n: u64) -> u64 {
    let mut x = n;
    let mut steps: u64 = 0;
    while x != 1 {
        if x % 2 == 0 {
            x /= 2;
        } else {
            x = 3 * x + 1;
        }
        steps += 1;
    }
    steps
}

fn mac(n: u64) -> u64 {
    let mut acc: u64 = 0;
    for i in 0..n {
        for j in 0..n {
            acc = acc.wrapping_add((i * j) ^ (i + j));
        }
    }
    acc
}

fn main() {
    let mut total: u64 = 0;
    for n in 1..1500000u64 {
        total = total.wrapping_add(collatz(n));
    }
    total = total.wrapping_add(mac(3000));
    println!("{}", total);
}
