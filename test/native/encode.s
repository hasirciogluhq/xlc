and x0, x1, #0xff
and x0, x1, #0xff00ff00ff00ff00
orr x0, x1, #0x8000000000000000
eor x0, x1, #0xf0f0f0f0f0f0f0f0
and x0, x1, #0xf00000000000000f
and x0, x1, #0x5555555555555555
and x0, x1, #0x7fffffff
and x0, x1, #0xfffffffffffffffe
lsl x0, x1, #5
lsr x0, x1, #7
asr x0, x1, #63
madd x0, x1, x2, x3
add w0, w1, w2
sub w0, w1, w2
mul w0, w1, w2
ldrb w0, [x1, #5]
strb w0, [x1, #5]
ldrh w0, [x1, #6]
strh w0, [x1, #6]
ldrsb x0, [x1, #3]
ldrsh x0, [x1, #6]
fadd d0, d1, d2
fsub s0, s1, s2
fmul d0, d1, d2
fdiv s0, s1, s2
fneg d0, d1
mov v0.16b, v1.16b
fmov d0, #1.0
fmov s3, #-0.125
fcmp d1, d2
fmov d0, x1
fmov s0, w1
fmov x0, d1
fmov w0, s1
scvtf d0, x1
scvtf s0, x1
ucvtf d0, x1
ucvtf s0, x1
fcvtzs x0, d1
fcvtzs x0, s1
fcvtzu x0, d1
fcvtzu x0, s1
fcvt d0, s1
fcvt s0, d1
ldr d0, [x1, #16]
ldr s0, [x1, #8]
str d0, [x1, #16]
str s0, [x1, #8]
ldar x0, [x1]
ldar w0, [x1]
ldarb w0, [x1]
stlr x0, [x1]
stlrh w0, [x1]
swpal x2, x3, [x1]
ldaddal w2, w3, [x1]
casal x2, x3, [x1]
ldaxr x0, [x1]
ldaxr w0, [x1]
ldaxrh w0, [x1]
ldaxrb w0, [x1]
stlxr w17, x16, [x1]
stlxr w17, w2, [x1]
stlxrh w17, w2, [x1]
stlxrb w17, w2, [x1]
cmp w3, w4, uxtb
cmp w3, w4, uxth
dmb ish
adr x9, 1f
1:
stp x19, x20, [sp, #16]
ldp x19, x20, [sp, #16]
stp d8, d9, [sp, #32]
ldp d8, d9, [sp, #32]
csinc x0, x1, x2, eq
2:
tbnz x3, #5, 2b
tbz x3, #40, 2b
mov w0, w1
movz w2, #0x1234
movz w2, #0x8000, lsl #16
movn w3, #0
movn w3, #0x1234, lsl #16
add w0, w1, #12
sub wsp, wsp, #16
and w0, w1, w2
orr w3, w4, w5
eor w6, w7, w8
cmp w1, w2
cmp w3, #100
ldr w0, [x1, #8]
str w2, [sp, #4092]
ldur w0, [x1, #-4]
stur w2, [x3, #255]
ldp w0, w1, [x2, #-8]
stp w3, w4, [sp, #252]
ldp w5, w6, [x7], #16
stp w8, w9, [sp, #-16]!
3:
cbz w4, 3b
cbnz w5, 3b
ldr x0, [x1, x2, lsl #3]
str x3, [x4, x5]
ldr w6, [x7, x8, lsl #2]
ldrsw x9, [x10, x11, lsl #2]
str w12, [x13, x14, lsl #2]
ldrh w0, [x1, x2, lsl #1]
ldrsh x0, [x1, x2, lsl #1]
strh w0, [x1, x2, lsl #1]
ldrb w0, [x1, x2]
ldrsb x0, [x1, x2]
strb w0, [x1, x2]
ldr d16, [x1, x2, lsl #3]
str d17, [x1, x2, lsl #3]
ldr s18, [x1, x2, lsl #2]
str s19, [sp, x2]
cmn x3, #5
cmp x4, #1, lsl #12
ccmp x1, x2, #4, ne
ccmp x30, #31, #0, lt
ccmn x5, #17, #9, hi
