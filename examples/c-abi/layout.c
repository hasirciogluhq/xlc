/* The C side of layout.xl: what the C compiler of the target says about each struct. */

struct A { char a; double b; };
struct B { char a; long long b; char c; };
struct C { short a; struct A b; char c; };
struct D { char a; double b[2]; short c; };
struct E { char a; float b; char c; };
struct F { char a[3]; short b; char c[5]; int d; };

#define OFFSET(type, member) ((int)(unsigned long)&((type *)0)->member)

int layoutOf(int which) {
    switch (which) {
    case 0: return sizeof(struct A);
    case 1: return OFFSET(struct A, b);
    case 2: return sizeof(struct B);
    case 3: return OFFSET(struct B, b);
    case 4: return OFFSET(struct B, c);
    case 5: return sizeof(struct C);
    case 6: return OFFSET(struct C, b);
    case 7: return OFFSET(struct C, c);
    case 8: return sizeof(struct D);
    case 9: return OFFSET(struct D, b);
    case 10: return OFFSET(struct D, c);
    case 11: return sizeof(struct E);
    case 12: return OFFSET(struct E, c);
    case 13: return sizeof(struct F);
    case 14: return OFFSET(struct F, b);
    case 15: return OFFSET(struct F, c);
    case 16: return OFFSET(struct F, d);
    }
    return -1;
}

/* A value behind the struct shows a wrong size on the stack too. */
int sumOf(struct B b, int last) { return b.a + (int)b.b + b.c * 10 + last * 100; }
