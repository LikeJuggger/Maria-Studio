Unicode true
RequestExecutionLevel user
Name "Maria Studio"
Caption "Maria Studio — Setup"
OutFile "${OUTPUT_FILE}"
InstallDir "$LOCALAPPDATA\Programs\Maria Studio"
SetCompressor zlib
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
  !insertmacro MUI_LANGDLL_DISPLAY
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
