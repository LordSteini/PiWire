Unicode true
!include "MUI2.nsh"
!include "x64.nsh"
!include "WinVer.nsh"
Name "PiWire"
OutFile "${OUTPUT}"
InstallDir "$LOCALAPPDATA\Programs\PiWire"
RequestExecutionLevel user
SetCompressor /SOLID lzma
ShowInstDetails show
ShowUninstDetails show
VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "PiWire"
VIAddVersionKey "FileDescription" "PiWire Installer"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" "PiWire contributors - MIT license"
!define MUI_ICON "${ICON}"
!define MUI_UNICON "${ICON}"
!define MUI_ABORTWARNING
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_LICENSE "${LICENSE}"
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_RUN "$INSTDIR\PiWire.exe"
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"
!insertmacro MUI_LANGUAGE "German"
Function .onInit
  ${IfNot} ${RunningX64}
    MessageBox MB_OK|MB_ICONSTOP "PiWire requires Windows x64."
    Abort
  ${EndIf}
  ${IfNot} ${AtLeastWin10}
    MessageBox MB_OK|MB_ICONSTOP "PiWire requires Windows 10 or later."
    Abort
  ${EndIf}
  SetRegView 64
FunctionEnd
Section "PiWire"
  SetShellVarContext current
  SetOutPath "$INSTDIR"
  File /r "${APPDIR}\*"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateShortcut "$SMPROGRAMS\PiWire.lnk" "$INSTDIR\PiWire.exe"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\PiWire" "DisplayName" "PiWire"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\PiWire" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\PiWire" "Publisher" "PiWire"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\PiWire" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\PiWire" "DisplayIcon" "$INSTDIR\PiWire.exe"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\PiWire" "UninstallString" '$"$INSTDIR\Uninstall.exe$"'
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\PiWire" "QuietUninstallString" '$"$INSTDIR\Uninstall.exe$" /S'
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\PiWire" "NoModify" 1
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\PiWire" "NoRepair" 1
  WriteRegStr HKCU "Software\Classes\PiWire.Project" "" "PiWire Project"
  WriteRegStr HKCU "Software\Classes\PiWire.Project\DefaultIcon" "" "$INSTDIR\PiWire.exe,0"
  WriteRegStr HKCU "Software\Classes\PiWire.Project\shell\open\command" "" '$"$INSTDIR\PiWire.exe$" $"%1$"'
  WriteRegStr HKCU "Software\Classes\.piwire\OpenWithProgids" "PiWire.Project" ""
SectionEnd
Section "Uninstall"
  SetShellVarContext current
  SetRegView 64
  Delete "$SMPROGRAMS\PiWire.lnk"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\PiWire"
  DeleteRegKey HKCU "Software\Classes\PiWire.Project"
  DeleteRegValue HKCU "Software\Classes\.piwire\OpenWithProgids" "PiWire.Project"
  !include "${UNINSTALL_FILES}"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
SectionEnd
