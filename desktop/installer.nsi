Unicode true
RequestExecutionLevel user
Name "Maria Studio"
Caption "Maria Studio — Setup"
OutFile "${OUTPUT_FILE}"
InstallDir "$LOCALAPPDATA\Programs\Maria Studio"
SetCompressor /SOLID lzma
SetCompress auto
ShowInstDetails show
ShowUnInstDetails show
VIProductVersion "${APP_VERSION}.0"
VIAddVersionKey "ProductName" "Maria Studio"
VIAddVersionKey "FileDescription" "Maria Studio Installer"
VIAddVersionKey "ProductVersion" "${APP_VERSION}"
VIAddVersionKey "FileVersion" "${APP_VERSION}"
VIAddVersionKey "LegalCopyright" "Maria Studio"
!include "MUI2.nsh"
!include "${PAYLOAD_INCLUDE}"
!define MUI_ICON "${ICON_FILE}"
!define MUI_UNICON "${ICON_FILE}"
!define MUI_ABORTWARNING
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_RUN "$INSTDIR\Maria Studio.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Launch Maria Studio"
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"
!insertmacro MUI_LANGUAGE "Ukrainian"
!insertmacro MUI_LANGUAGE "Russian"

Function .onInit
  SetShellVarContext current
  IfSilent quiet
  !insertmacro MUI_LANGDLL_DISPLAY
  Goto check
  ; Оновлення з програми: до 40 секунд чекаємо, поки вона закриється.
  quiet:
  StrCpy $1 0
  wait:
    ClearErrors
    IfFileExists "$INSTDIR\Maria Studio.exe" 0 done
    FileOpen $0 "$INSTDIR\Maria Studio.exe" a
    IfErrors 0 free
    IntOp $1 $1 + 1
    IntCmp $1 40 0 0 busy
    Sleep 1000
    Goto wait
  busy:
    Abort
  free:
    FileClose $0
    Goto done
  check:
    FindWindow $0 "" "Maria Studio"
    StrCmp $0 0 done
    MessageBox MB_OKCANCEL|MB_ICONEXCLAMATION "Please close Maria Studio before installing the update." IDOK check
    Abort
  done:
FunctionEnd

Section "Maria Studio" SEC_APP
  SetShellVarContext current
  DetailPrint "Installing Maria Studio..."
  !insertmacro InstallPayload
  SetOutPath "$INSTDIR"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateDirectory "$SMPROGRAMS\Maria Studio"
  CreateShortcut "$DESKTOP\Maria Studio.lnk" "$INSTDIR\Maria Studio.exe" "" "$INSTDIR\Maria Studio.exe" 0
  CreateShortcut "$SMPROGRAMS\Maria Studio\Maria Studio.lnk" "$INSTDIR\Maria Studio.exe"
  CreateShortcut "$SMPROGRAMS\Maria Studio\Uninstall.lnk" "$INSTDIR\Uninstall.exe"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\MariaStudio" "DisplayName" "Maria Studio"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\MariaStudio" "DisplayVersion" "${APP_VERSION}"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\MariaStudio" "Publisher" "Maria Studio"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\MariaStudio" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\MariaStudio" "DisplayIcon" "$INSTDIR\Maria Studio.exe"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\MariaStudio" "UninstallString" '$\"$INSTDIR\Uninstall.exe$\"'
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\MariaStudio" "NoModify" 1
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\MariaStudio" "NoRepair" 1
  IfSilent 0 +2
    Exec '"$INSTDIR\Maria Studio.exe"'
SectionEnd

Function un.onInit
  SetShellVarContext current
FunctionEnd

Section "Uninstall"
  SetShellVarContext current
  Delete "$DESKTOP\Maria Studio.lnk"
  Delete "$SMPROGRAMS\Maria Studio\Maria Studio.lnk"
  Delete "$SMPROGRAMS\Maria Studio\Uninstall.lnk"
  RMDir "$SMPROGRAMS\Maria Studio"
  !insertmacro UninstallPayload
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\MariaStudio"
  DetailPrint "Your saved workspace in AppData was preserved."
SectionEnd
