# Captures README screenshots from demo mode (made-up example data, never your real chats).
# Intern must be running. Usage: powershell -ExecutionPolicy Bypass -File tools\screenshots.ps1
$root = Split-Path $PSScriptRoot -Parent
$out = Join-Path $root 'docs\screenshots'; New-Item -ItemType Directory -Force $out | Out-Null
$edge = @("${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe", "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
$shots = @(
  @{ name = 'agent';  hash = 'demo=agent&theme=dark' },
  @{ name = 'chat';   hash = 'demo=chat&theme=light' },
  @{ name = 'visuals'; hash = 'demo=visuals&theme=light' },
  @{ name = 'paper';  hash = 'demo=agent&theme=paper' },
  @{ name = 'guide';  hash = 'demo=guide&theme=dark' },
  @{ name = 'setup';  hash = 'demo=setup&theme=light' },
  @{ name = 'models'; hash = 'demo=models&theme=dark' },
  @{ name = 'math';   hash = 'demo=math&theme=light' },
  @{ name = 'editor'; hash = 'demo=editor&theme=light' },
  @{ name = 'modelmenu'; hash = 'demo=modelmenu&theme=dark' },
  @{ name = 'plugins'; hash = 'demo=plugins&theme=dark' }
)
foreach ($s in $shots) {
  $profile = Join-Path $env:TEMP ("intern-shot-" + [guid]::NewGuid().ToString('N'))
  $file = Join-Path $out ($s.name + '.png')
  & $edge --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=1 --window-size=1440,900 `
    "--user-data-dir=$profile" --virtual-time-budget=9000 "--screenshot=$file" "http://localhost:47821/#$($s.hash)" 2>$null | Out-Null
  Start-Sleep -Milliseconds 500
  Remove-Item $profile -Recurse -Force -ErrorAction SilentlyContinue
  "$($s.name): " + $(if (Test-Path $file) { (Get-Item $file).Length } else { 'failed' })
}
