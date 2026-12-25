@echo off
set LL=C:\Program Files\LLVM\bin
cl -nologo -c -Od -GS- -Zl -DHEADER -Z7 -Ycwin_pdb.h -Fpwin_pdb.pch -FoHEADER.obj win_pdb.cpp
cl -nologo -c -Od -GS- -Zl -DUSER -Z7 -Yuwin_pdb.h -Fpwin_pdb.pch -FoUSER.obj win_pdb.cpp
cl -nologo -c -Od -GS- -Zl -Z7 c.c
"%LL%\clang-cl.exe" -nologo -c -Od -GS- -Zl -Z7 -FoD:\x\clangc.obj c.c
xlc one.xl D:\x\c.obj -g --allow W0301 -o abs.exe
xlc one.xl D:\x\c.obj --allow W0301 -o nog.exe
xlc square.xl D:\x\HEADER.obj D:\x\USER.obj -g --allow W0301 -o abspch.exe
xlc one.xl D:\x\c.obj D:\x\HEADER.obj -g --allow W0301 -o header.exe
mkdir crc
xlc one.xl c.obj -g --allow W0301 -o crc.exe
python patch.py crc.pdb crc\crc.pdb
copy /y crc\crc.pdb crc.pdb >nul
xlc one.xl --emit=obj -g --allow W0301 -o one.obj
"%LL%\lld-link.exe" -nologo -debug -entry:mainCRTStartup -subsystem:console -nodefaultlib -out:lldone.exe one.obj c.obj kernel32.lib
link -nologo -debug -incremental:no -entry:mainCRTStartup -subsystem:console -nodefaultlib -out:msone.exe one.obj c.obj kernel32.lib
"%LL%\lld-link.exe" -nologo -debug -entry:mainCRTStartup -subsystem:console -nodefaultlib -out:lldrel.exe c.obj one.obj kernel32.lib
"%LL%\llvm-readobj.exe" --codeview clangc.obj | findstr /c:"ObjectName" /c:"Hot"
for %%e in (abs nog abspch header crc lldone msone lldrel) do (
  echo ##### %%e
  "C:\Program Files (x86)\Windows Kits\10\Debuggers\x64\cdb.exe" -y D:\x -c "!sym noisy; .lines -e; bu %%e!twice; g; kn 2; dv /t; x /v %%e!*; q" %%e.exe 2>&1 | findstr /c:"symbols & lines" /c:"prv" /c:"pub func" /c:"int " /c:"locals" /c:"00 0" /c:"01 0"
)
