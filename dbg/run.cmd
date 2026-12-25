@echo off
set LL=C:\Program Files\LLVM\bin
cl -nologo -c -Od -GS- -Zl -DHEADER -Z7 -Ycwin_pdb.h -Fpwin_pdb.pch -FoHEADER.obj win_pdb.cpp
cl -nologo -c -Od -GS- -Zl -DUSER -Z7 -Yuwin_pdb.h -Fpwin_pdb.pch -FoUSER.obj win_pdb.cpp
cl -nologo -c -Od -GS- -Zl -DSERVER -Zi -Fdtypes.pdb -FoSERVER.obj win_pdb.cpp
cl -nologo -c -Od -GS- -Zl -Z7 c.c
xlc one.xl c.obj -g --allow W0301 -o cc.exe
xlc win_pdb.xl HEADER.obj USER.obj SERVER.obj -g --allow W0301 -o win_pdb.exe
xlc one.xl --emit=obj -g --allow W0301 -o one.obj
xlc win_pdb.xl --emit=obj -g --allow W0301 -o wp.obj
echo LINK
link -nologo -debug -incremental:no -entry:mainCRTStartup -subsystem:console -nodefaultlib -out:msone.exe one.obj c.obj kernel32.lib
link -nologo -debug -incremental:no -entry:mainCRTStartup -subsystem:console -nodefaultlib -out:mswp.exe wp.obj HEADER.obj USER.obj SERVER.obj kernel32.lib
for %%e in (cc msone) do (
  echo ##### %%e
  "C:\Program Files (x86)\Windows Kits\10\Debuggers\x64\cdb.exe" -y D:\x -c "!sym noisy; .lines -e; bu %%e!twice; g; kn 2; dv /t; x /v %%e!*; q" %%e.exe 2>&1 | findstr /c:"symbols & lines" /c:"prv" /c:"pub func" /c:"int " /c:"locals" /c:"00 0" /c:"01 0"
)
for %%e in (win_pdb mswp) do (
  echo ##### %%e
  "C:\Program Files (x86)\Windows Kits\10\Debuggers\x64\cdb.exe" -y D:\x -c "!sym noisy; .lines -e; bu %%e!ovalArea; g; kn 2; dv /t; x /v %%e!*; q" %%e.exe 2>&1 | findstr /c:"symbols & lines" /c:"prv" /c:"pub func" /c:"int " /c:"locals" /c:"00 0" /c:"01 0" /c:"struct"
)
