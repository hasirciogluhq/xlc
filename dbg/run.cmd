@echo off
cl -nologo -c -Od -GS- -Zl -DHEADER -Z7 -Ycwin_pdb.h -Fpwin_pdb.pch -FoHEADER.obj win_pdb.cpp
cl -nologo -c -Od -GS- -Zl -DUSER -Z7 -Yuwin_pdb.h -Fpwin_pdb.pch -FoUSER.obj win_pdb.cpp
cl -nologo -c -Od -GS- -Zl -Z7 c.c
xlc one.xl c.obj -g --allow W0301 -o cc.exe
xlc square.xl HEADER.obj USER.obj -g --allow W0301 -o pch.exe
link -nologo -debug -incremental:no -entry:twice -subsystem:console -nodefaultlib -out:msc.exe c.obj
link -nologo -debug -incremental:no -entry:squareArea -subsystem:console -nodefaultlib -out:mspch.exe HEADER.obj USER.obj
"C:\Program Files\LLVM\bin\lld-link.exe" -nologo -debug -entry:twice -subsystem:console -nodefaultlib -out:lldc.exe c.obj
"C:\Program Files\LLVM\bin\lld-link.exe" -nologo -debug -entry:squareArea -subsystem:console -nodefaultlib -out:lldpch.exe HEADER.obj USER.obj
for %%e in (cc pch msc mspch lldc lldpch) do (
  echo ##### %%e
  "C:\Program Files (x86)\Windows Kits\10\Debuggers\x64\cdb.exe" -y D:\x -c "!sym noisy; ld %%e; x /v %%e!*; q" %%e.exe 2>&1 | findstr /c:"symbols & lines" /c:"prv" /c:"pub func"
)
"C:\Program Files\Git\bin\bash.exe" -c "for f in HEADER.obj USER.obj c.obj cc.pdb pch.pdb msc.pdb mspch.pdb lldc.pdb lldpch.pdb; do echo @@@@@ $f; gzip -9c $f | base64 -w 200; done; echo @@@@@ end"
