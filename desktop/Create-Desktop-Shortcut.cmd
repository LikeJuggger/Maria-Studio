@echo off
setlocal
set "MARIA_DESKTOP_DIR=%~dp0"
powershell.exe -NoProfile -Command "$here=$env:MARIA_DESKTOP_DIR; $desktop=[Environment]::GetFolderPath('Desktop'); $shell=New-Object -ComObject WScript.Shell; $link=$shell.CreateShortcut((Join-Path $desktop 'Maria Studio.lnk')); $link.TargetPath=(Join-Path $here 'Launch-Windows.cmd'); $link.WorkingDirectory=$here; $link.Description='Maria Studio'; $link.WindowStyle=7; $ico=Join-Path $here '..\app\icon.ico'; if (Test-Path $ico) {$link.IconLocation=$ico}; $link.Save(); Write-Output 'Shortcut created.'"
if errorlevel 1 pause
