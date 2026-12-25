// The C++ peer of win_pdb.xl, compiled by cl.exe three times: HEADER makes the precompiled header
// (/Yc), USER takes its first types from it (/Yu), and SERVER has its types in a PDB (/Zi).
#include "win_pdb.h"

#if defined(USER)
struct Square {
    int side;
    Circle inner;
};
extern "C" int squareArea(int n) {
    Square s;
    s.side = n;
    s.inner.radius = 1;
    return s.side * s.side - s.inner.area(3);
}
#elif defined(SERVER)
struct Oval {
    int wide;
    int high;
};
extern "C" int ovalArea(int n) {
    Oval o;
    o.wide = n;
    o.high = n + 1;
    return o.wide * o.high * 3;
}
#endif
