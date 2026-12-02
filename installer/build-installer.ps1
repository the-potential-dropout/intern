# Builds Intern-Setup.exe (the Windows installer) with the C# compiler that ships with Windows.
param([string]$Out = "$PSScriptRoot\Intern-Setup.exe")
$fw = "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319"
$root = Split-Path $PSScriptRoot -Parent
& "$fw\csc.exe" /nologo /target:winexe /optimize "/win32icon:$root\app.ico" "/out:$Out" `
  /r:System.Windows.Forms.dll /r:System.Drawing.dll /r:System.IO.Compression.dll /r:System.IO.Compression.FileSystem.dll "$PSScriptRoot\Setup.cs"
exit $LASTEXITCODE
