# Rebuilds Intern.exe from src\ using the C# compiler that ships with Windows.
param([string]$Out = "$PSScriptRoot\Intern.exe")
$fw = "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319"
$wm = "$env:WINDIR\System32\WinMetadata"
$refs = @(
  'System.Web.Extensions.dll', 'System.Windows.Forms.dll', 'System.Drawing.dll', 'System.Management.dll', 'System.IO.Compression.dll', 'System.IO.Compression.FileSystem.dll',
  "$fw\System.Runtime.dll", "$fw\System.Runtime.WindowsRuntime.dll",
  "$wm\Windows.Foundation.winmd", "$wm\Windows.Data.winmd", "$wm\Windows.Storage.winmd",
  "$wm\Windows.Graphics.winmd", "$wm\Windows.Media.winmd", "$wm\Windows.Globalization.winmd"
) | ForEach-Object { "/r:$_" }
& "$fw\csc.exe" /nologo /target:winexe /optimize "/win32icon:$PSScriptRoot\app.ico" "/out:$Out" @refs (Get-ChildItem "$PSScriptRoot\src\*.cs").FullName
exit $LASTEXITCODE


