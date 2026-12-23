; 墨笺 Markdown 编辑器 —— 独立卸载器（NSIS 封装）
; 作用：把 uninstall.ps1 打进单个 exe，双击即用；不带任何安装界面。
; 编译：makensis uninstaller.nsi

Unicode true
!include "FileFunc.nsh"
!insertmacro GetParameters

Name "Mojian Uninstaller"
Caption "Uninstalling Mojian"
OutFile "uninstall-mojian.exe"
Icon "app.ico"
UninstallIcon "app.ico"
RequestExecutionLevel user
SilentInstall silent
SetCompressor /SOLID lzma
BrandingText "Mojian Markdown Editor"

VIProductVersion "0.1.0.0"
VIAddVersionKey /LANG=1033 "ProductName" "Mojian Uninstaller"
VIAddVersionKey /LANG=1033 "FileDescription" "Uninstaller for Mojian Markdown Editor"
VIAddVersionKey /LANG=1033 "FileVersion" "0.1.0.0"
VIAddVersionKey /LANG=1033 "ProductVersion" "0.1.0"
VIAddVersionKey /LANG=1033 "LegalCopyright" "MIT License"

Section "Main"
  InitPluginsDir
  SetOutPath "$PLUGINSDIR"
  File /oname=mojian-uninstall.ps1 "uninstall.ps1"

  ${GetParameters} $R9

  ExecWait '"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -STA -WindowStyle Hidden -File "$PLUGINSDIR\mojian-uninstall.ps1" $R9' $R8

  Delete "$PLUGINSDIR\mojian-uninstall.ps1"
SectionEnd
