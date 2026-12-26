// The C side of mixed.xl: clang-cl /c /kernel /GS /O2 mixed.c
void fillBytes(unsigned char *bytes, int n);

int sumOfFill(int n) {
    unsigned char buffer[64];
    int sum = 0;
    if (n > 64) return -1;
    fillBytes(buffer, n);
    for (int i = 0; i < n; i++) sum += buffer[i];
    return sum;
}

#pragma code_seg("PAGE")
int pagedTriple(int n) { return n * 3; }

#pragma code_seg("INIT")
int earlyFive(int n) { return n * 5; }
