@ The T32 words of test/native/thumb.xl, in its order. run.sh assembles this for thumbv7 and
@ compares the halfwords.
.syntax unified
.thumb
start:
add.w r0, r1, r2
subs.w r3, r3, r1
cmp.w r4, r2
mov.w r11, sp
mov.w sp, r12
mvn.w r1, r1
lsls.w r12, r1, #12
orr.w r0, r1, r2, lsr #3
lsr.w r1, r1, r2
add.w r1, sp, #4
sub.w r12, r11, #1008
mov.w r7, #248
mvn.w r0, #0
cmp.w r2, #64
bic r12, r12, #7
orr r1, r1, #1048576
adc r1, r1, #0
rsbs.w r0, r0, #0
add.w sp, sp, #16
movw r12, #0x1234
movt r12, #0xabcd
add r4, pc
nop
mov pc, lr
nop
mul r0, r1, r2
mla r0, r2, r3, r0
umull r0, r1, r2, r3
ldr r0, [r11, #-8]
str r0, [r11, #-200]
ldr.w r2, [r1, #4000]
ldrb.w r3, [r2, #7]
strb r3, [r2, #-9]
ldrh.w r0, [r1, #2]
strh r0, [r1, #-2]
ldrsb.w r0, [r1, #1]
ldrsh r0, [r1, #-4]
ldr.w r5, [pc, #4]
push.w {r11, lr}
pop.w {r11, pc}
str r0, [sp, #-4]!
ldr r0, [sp], #4
sxtb.w r0, r1
uxtb.w r0, r1
sxth.w r0, r1
uxth.w r0, r1
bx lr
nop
blx r3
nop
svc #0
nop
udf.w #1
dmb ish
clrex
ldrex r0, [r12]
strex r2, r1, [r12]
ldrexd r0, r1, [r12]
strexd r2, r6, r7, [r12]
ldrexb r0, [r12]
strexh r2, r1, [r12]
vadd.f64 d0, d1, d2
vmov s2, r1
vcvt.f64.u32 d2, s4
vmrs APSR_nzcv, fpscr
vstr d8, [r0, #40]
vldr d9, [r11, #16]
vpush {d8, d9, d10}
vpop {d8, d9, d10}
vmov r0, s18
vmov d10, r4, r5
it lt
movlt r0, r3
it eq
cmpeq r0, r2
it lt
rsblt r0, r0, #0
it hs
subhs r3, r3, r1
it hs
movhs r2, #64
it ne
addne r1, r1, #1
it eq
cmpeq r1, r5
b.w end
bl end
beq.w end
nop.w
end:
nop.w
