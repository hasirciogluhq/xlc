// bench twin of hashmap.xl.
use std::collections::HashMap;

fn main() {
    let mut m: HashMap<u64, u64> = HashMap::new();
    let n: u64 = 400000;
    for i in 0..n {
        m.insert(i * 2654435761 % 1000003, i);
    }
    let mut sum: u64 = 0;
    for round in 0..5u64 {
        for i in 0..n {
            if let Some(v) = m.get(&((i + round) * 2654435761 % 1000003)) {
                sum = sum.wrapping_add(*v);
            }
        }
    }
    println!("{} {}", m.len(), sum);
}
