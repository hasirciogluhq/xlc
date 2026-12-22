.intel_syntax noprefix
mov rax, rcx
mov r8d, eax
mov sil, dl
mov ax, r9w
mov rax, qword ptr [rbp - 8]
mov ecx, dword ptr [rsp + 16]
mov r12, qword ptr [r13]
mov rdx, qword ptr [r12 + 0x1000]
mov al, byte ptr [rdi + rcx]
mov qword ptr [rax + 8*r11 + 24], r10
mov word ptr [rbx], cx
mov byte ptr [rbp - 1], dil
mov rax, qword ptr [rip]
mov ecx, dword ptr [8*rcx + 16]
mov eax, 5
mov rax, -1
movabs r9, 0x123456789
mov r10d, 0xffffffff
mov cl, 7
mov sil, 7
mov dx, 0x1234
mov dword ptr [rbp - 4], 9
mov qword ptr [rsp], -3
mov byte ptr [rax], 1
mov word ptr [rcx], 0x100
movzx eax, cl
movzx eax, sil
movzx r8d, word ptr [rdi]
movsx rax, byte ptr [rcx]
movsxd rax, ecx
movsx ecx, dx
movsxd r9, dword ptr [rbp - 12]
lea rax, [rbp - 32]
lea rdi, [rip]
lea eax, [rax + 4*rcx + 3]
add rax, rcx
sub r9d, eax
xor eax, eax
cmp cl, dl
and rax, qword ptr [rbp - 16]
or qword ptr [rbx + 8], rdx
add rsp, 16
sub rsp, 4096
cmp eax, -1
and cl, 15
add word ptr [rax], 300
sbb edx, 0
adc rdx, rcx
cmp qword ptr [rbp - 8], 0
cmp byte ptr [rdi], 10
test rax, rax
test cl, 1
test edx, 256
not rax
neg ecx
mul rcx
imul r8
div ecx
idiv rcx
neg r8b
imul rax, rcx
imul ecx, edx, 10
imul rax, rdx, 1000
inc rcx
dec cl
shl rax, cl
sar edx, cl
shr rax, 1
shl ecx, 5
sar rax, 63
shr r11d, 31
shld edx, eax, cl
shrd eax, edx, cl
shld edx, eax, 4
shrd eax, edx, 4
cqo
cdq
cwd
sete al
setl sil
setne cl
setb r9b
cmovne rax, rcx
cmovl ecx, edx
push rbp
push r12
pop rbx
pop r15
push 1
push 1000
push qword ptr [rbp + 16]
pop qword ptr [rax]
call rax
call r11
jmp rdx
call qword ptr [rip]
jmp qword ptr [rax + 8]
ret
ret 4
leave
nop
int3
ud2
pause
syscall
int 0x80
cpuid
xgetbv
rdtsc
mfence
lfence
sfence
hlt
cld
lock xadd qword ptr [rdi], rax
xchg dword ptr [rcx], eax
xchg rcx, rdx
lock cmpxchg byte ptr [rdi], cl
lock cmpxchg qword ptr [r8], r9
lock cmpxchg8b qword ptr [rsi]
lock cmpxchg16b xmmword ptr [rsi]
lock xadd dword ptr [rbx], ecx
rep movsb
rep stosb
movsd xmm0, qword ptr [rbp - 8]
movss dword ptr [rax], xmm1
movsd xmm8, xmm1
addsd xmm0, xmm1
mulss xmm2, xmm3
subsd xmm0, qword ptr [rip]
divsd xmm9, xmm10
sqrtsd xmm0, xmm0
minss xmm1, xmm2
maxsd xmm1, xmm2
ucomisd xmm0, xmm1
ucomiss xmm1, xmm0
cvtsi2sd xmm0, rax
cvtsi2ss xmm1, ecx
cvttsd2si rax, xmm0
cvttss2si ecx, xmm1
cvtss2sd xmm0, xmm1
cvtsd2ss xmm0, xmm0
movq xmm0, rax
movd xmm1, ecx
movq rax, xmm0
movd eax, xmm1
movq xmm0, qword ptr [rax]
movq qword ptr [rax], xmm0
xorps xmm0, xmm0
xorpd xmm1, xmm2
andps xmm3, xmm4
andpd xmm5, xmm6
movaps xmm7, xmm2
movaps xmm8, xmm15
movq xmm12, r9
addsd xmm9, qword ptr [r13 + 8*rcx + 16]
fld qword ptr [rsp]
fld dword ptr [rbp - 4]
fstp dword ptr [rbp - 4]
fstp qword ptr [rsp + 8]
fild qword ptr [rsp]
fistp qword ptr [rsp]
fisttp qword ptr [rsp]
fnstcw word ptr [rsp]
fldcw word ptr [rsp + 2]
