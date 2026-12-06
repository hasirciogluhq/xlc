// bench twin of structs.xl.
#[derive(Clone, Copy)]
struct V2 {
    x: i64,
    y: i64,
}

#[derive(Clone, Copy)]
struct Particle {
    pos: V2,
    vel: V2,
}

fn add(a: V2, b: V2) -> V2 {
    V2 { x: a.x + b.x, y: a.y + b.y }
}

fn scale(a: V2, k: i64) -> V2 {
    V2 { x: a.x * k, y: a.y * k }
}

fn bounce(p: Particle) -> Particle {
    let mut v = p.vel;
    if p.pos.x < 0 || p.pos.x > 100000 {
        v = V2 { x: -v.x, y: v.y };
    }
    if p.pos.y < 0 || p.pos.y > 100000 {
        v = V2 { x: v.x, y: -v.y };
    }
    Particle { pos: add(p.pos, v), vel: v }
}

fn main() {
    let mut ps: Vec<Particle> = Vec::new();
    for i in 0..1000i64 {
        ps.push(Particle {
            pos: V2 { x: i * 97 % 100000, y: i * 31 % 100000 },
            vel: scale(V2 { x: i % 13 - 6, y: i % 7 - 3 }, 3),
        });
    }
    for _step in 0..3000 {
        for i in 0..ps.len() {
            ps[i] = bounce(ps[i]);
        }
    }
    let mut sum: i64 = 0;
    for p in &ps {
        sum += p.pos.x * 3 + p.pos.y;
    }
    println!("{}", sum);
}
