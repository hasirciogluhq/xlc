@echo off
cl -nologo -c -Od -GS- -Zl -DHEADER -Z7 -Ycwin_pdb.h -Fpwin_pdb.pch -FoHEADER.obj win_pdb.cpp
cl -nologo -c -Od -GS- -Zl -DUSER -Z7 -Yuwin_pdb.h -Fpwin_pdb.pch -FoUSER.obj win_pdb.cpp
cl -nologo -c -Od -GS- -Zl -DSERVER -Zi -Fdtypes.pdb -FoSERVER.obj win_pdb.cpp
cl -nologo -c -Od -GS- -Zl -DSERVER -Z7 -FoPLAIN.obj win_pdb.cpp
cl -nologo -c -Od -GS- -Zl -Z7 c.c
"C:\Program Files\LLVM\bin\clang-cl.exe" -nologo -c -Od -GS- -Zl -Z7 -Foclangc.obj c.c
xlc none.xl -g --allow W0301 -o none.exe
xlc one.xl c.obj -g --allow W0301 -o cc.exe
xlc one.xl clangc.obj -g --allow W0301 -o clangc.exe
xlc oval.xl PLAIN.obj -g --allow W0301 -o plain.exe
xlc oval.xl SERVER.obj -g --allow W0301 -o server.exe
xlc square.xl HEADER.obj USER.obj -g --allow W0301 -o pch.exe
xlc win_pdb.xl HEADER.obj USER.obj PLAIN.obj -g --allow W0301 -o both.exe
link -nologo -debug -incremental:no -entry:ovalArea -subsystem:console -nodefaultlib -out:ms.exe SERVER.obj
"C:\Program Files\LLVM\bin\lld-link.exe" -nologo -debug -entry:ovalArea -subsystem:console -nodefaultlib -out:lld.exe SERVER.obj
for %%e in (none cc clangc plain server pch both ms lld) do (
  echo ##### %%e
  "C:\Program Files (x86)\Windows Kits\10\Debuggers\x64\cdb.exe" -y D:\x -c "!sym noisy; .lines -e; ld %%e; lm v m %%e; x /v %%e!*; q" %%e.exe 2>&1 | findstr /c:"DBGHELP" /c:"prv" /c:"pub func"
)
