.intel_syntax noprefix
pause
mov rax, rsp
mov r8, rbx
cpuid
mov r9, rbx
mov rbx, r8
xgetbv
mov rax, qword ptr [rdi]
mov rsp, qword ptr [rdi + 8]
mov rbp, qword ptr [rdi + 16]
mov r12, qword ptr [rdi + 32]
mov r15, qword ptr [rdi + 56]
jmp rax
mov rsp, rdi
mov rbp, rsi
jmp rdx
mov rax, rbp
syscall
test rax, rax
xor ebp, ebp
pop rax
pop rdi
call rax
mov eax, 60
xor edi, edi
mov eax, 1
mov rcx, -1
mov rdx, 0x123456789
mov cl, 5
mov word ptr [rax], 5
mov qword ptr [rsp + 8], rcx
mov dword ptr [rbp - 4], 7
mov byte ptr [rdi], dl
lea rax, [rbx + 8*rcx + 16]
lea rdi, [rip + 16]
movzx eax, byte ptr [rsi]
movzx ecx, dx
movsx rax, word ptr [rdi]
movsx rcx, bl
add rcx, 3
sub rsp, 4096
and rdx, rcx
or ecx, 0x100
xor r8, r9
cmp rcx, qword ptr [rbp - 8]
cmp byte ptr [rdi], 0
test rcx, rdx
inc rcx
dec dword ptr [rax]
neg rdx
not rcx
shl rax, 3
shr rdx, 1
sar rcx, cl
imul rax, rbx
imul rax, rbx, 10
mul rcx
div rcx
idiv r8
push rbx
pop r12
push 5
ret
nop
int3
ud2
hlt
rdtsc
mfence
lfence
sfence
leave
cld
rep movsb
rep stosb
sete cl
setne dil
cmovne rax, rbx
lock xadd qword ptr [rdi], rax
xchg dword ptr [rcx], edx
lock cmpxchg qword ptr [rsi], rdx
mov rax, qword ptr fs:[0x28]
mov rcx, qword ptr gs:[rax]
mov ah, bl
mov ch, 5
movzx eax, ah
movsx ecx, bh
add dh, cl
xor ah, ah
mov byte ptr [rdi], ah
mov bh, byte ptr [rsi + 1]
shr ah, 4
test ch, ch
sete dh
inc bh
cmp ah, 16
xchg ch, dl
movzx ecx, sil
mov ax, r9w
lea r10, [rbx + 4]
mov dil, r8b
.code32
mov eax, ebx
int 0x80
push ebp
mov ebp, esp
mov eax, dword ptr [ebp + 8]
mov dword ptr [esp + 4], ecx
lea eax, [ebx + 4*ecx + 8]
lock cmpxchg8b qword ptr [esi]
xchg dword ptr [ecx], edx
call dword ptr fs:[0xc0]
mov ecx, dword ptr fs:[0x18]
cpuid
pause
leave
ret
ret 12
movzx eax, byte ptr [ecx]
movsx ecx, word ptr [edx]
sete cl
shl eax, 2
sar edx, cl
push 100
pop ebx
mov dword ptr [eax], 0x12345678
lock xadd dword ptr [edx], ecx
mov ah, bl
movzx eax, ah
mov byte ptr [esi], dh
setne bh
movzx eax, dl
mov bx, cx
