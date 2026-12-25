# Patches a copy of a PDB: sets the data crc of every section contribution, in place.
import subprocess,struct,sys,shutil
src,dst=sys.argv[1:3]
P=r"C:\Program Files\LLVM\bin\llvm-pdbutil.exe"
subprocess.run([P,"export","-stream=3","-out=s.bin",src],check=True,stdout=subprocess.DEVNULL)
s=open("s.bin","rb").read(); b=bytearray(open(src,"rb").read()); at=b.find(s[:4000])
print("dbi at",at)
modi,sc=struct.unpack("<II",s[24:32])
o=64+modi+4
while o+28<=64+modi+sc: struct.pack_into("<I",b,at+o+20,0x12345678+o); o+=28
o=64
while o<64+modi:
    struct.pack_into("<I",b,at+o+4+20,0x12345678)
    e=o+64
    e=s.index(b"\0",e)+1; e=s.index(b"\0",e)+1; o=(e+3)&~3
open(dst,"wb").write(b)
