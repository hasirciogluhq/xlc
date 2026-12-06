// bench twin of vecs.xl.
fn vectors(rounds: u64) -> u64 {
    let mut sum: u64 = 0;
    for r in 0..rounds {
        let mut v: Vec<u64> = Vec::new();
        for i in 0..20000u64 {
            v.push(i.wrapping_mul(r) + 7);
        }
        for i in 0..v.len() {
            sum = sum.wrapping_add(v[i]);
        }
        while v.len() > 10000 {
            sum = sum.wrapping_add(v.pop().unwrap());
        }
    }
    sum
}

fn strings(rounds: u64) -> u64 {
    let mut count: u64 = 0;
    for r in 0..rounds {
        let mut s: Vec<u8> = Vec::new();
        for i in 0..5000u64 {
            s.push((b'a' as u64 + (i + r) % 26) as u8);
            if i % 7 == 0 {
                s.extend_from_slice(b" xl");
            }
        }
        for i in 0..s.len() {
            if s[i] == b'x' {
                count = count.wrapping_add(i as u64);
            }
        }
    }
    count
}

fn main() {
    let total = vectors(800).wrapping_add(strings(800));
    println!("{}", total);
}
