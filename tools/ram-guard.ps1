# Intern RAM Guard: lets local AI models use as much RAM as the computer can give, and steps in only when Windows
# is about to freeze. It doesn't use a fixed "free RAM" floor; it watches for the signs of a freeze:
#   - free RAM almost gone (Available < CriticalGB)
#   - thrashing: low free RAM *and* Windows pulling a lot back from disk every second, for a sustained time
#   - commit almost exhausted (programs about to be refused memory)
#   - the system stalling (this script's own 1-second loop suddenly taking several seconds)
# When it trips: 1) ask Ollama and LM Studio to unload their models; 2) if memory isn't back within a few
# seconds, end the biggest model process (LM Studio / Ollama engine) directly. Other apps are never touched.
# Intern starts it and turns it on/off with the "ramGuard" setting in intern-settings.json (the shield button).
param(
  [string]$SettingsFile = (Join-Path (Split-Path $PSScriptRoot) 'intern-settings.json'),
  [double]$CriticalGB  = 0.25,  # trip immediately below this (checked 4x a second when memory is low; Windows keeps
                                #  ~0.3-0.5 GB free by trimming, so a model only gets here when it's really running out)
  [double]$LowGB       = 1.0,   # below this, trip only if Windows is thrashing
  [double]$ThrashMBps  = 40,    # disk reads (hard faults) per second that count as thrashing
  [int]   $ThrashSecs  = 20,    # ...sustained this long (a model's first reply reads its weights from the SSD
                                #    for ~10-15 s while Windows makes room; that's normal and must not count)
  [double]$CommitPct   = 95,    # trip when this much of the commit limit is used
  [double]$StallSecs   = 3,     # a 1-second loop taking this long means the system is stalling
  [string]$Dir         = "$env:LOCALAPPDATA\Intern\RamGuard"
)
$ErrorActionPreference = 'SilentlyContinue'
New-Item -ItemType Directory -Force $Dir | Out-Null
$Log = Join-Path $Dir 'ram-guard.log'
$mutex = New-Object Threading.Mutex($false, 'Local\InternRamGuard')   # one guard at a time
if (-not $mutex.WaitOne(0)) { exit }
(Get-Process -Id $PID).PriorityClass = 'High'   # keep running even when the system is under pressure

function Write-Log($msg) {
  Add-Content -Path $Log -Value ("{0} {1}" -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $msg)
  if ((Get-Item $Log).Length -gt 2MB) { Move-Item $Log "$Log.old" -Force }
}
function Test-GuardOn {
  try { $s = Get-Content $SettingsFile -Raw | ConvertFrom-Json; return $s.ramGuard -ne $false } catch { return $true }
}
function Get-ModelProcesses {
  Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -match '\\\.lmstudio\\|\\LM Studio\\|\\Ollama\\|llama-server|llama-cli' } |
    ForEach-Object { $p = Get-Process -Id $_.ProcessId; if ($p) { [pscustomobject]@{ Id = $p.Id; Name = $p.Name; GB = $p.PrivateMemorySize64 / 1GB } } } |
    Sort-Object GB -Descending
}
$Notify = {
  param($text)
  try {
    Add-Type -AssemblyName System.Windows.Forms, System.Drawing
    $n = New-Object Windows.Forms.NotifyIcon
    $n.Icon = [Drawing.SystemIcons]::Warning; $n.Visible = $true
    $n.ShowBalloonTip(8000, 'Intern RAM Guard', $text, 'Warning')
    Start-Sleep 9; $n.Dispose()
  } catch {}
}
function Unload-Models($reason) {
  Write-Log "TRIP: $reason"
  # Step 1: polite unloads, each with a time limit in case the system is slow
  Get-CimInstance Win32_Process -Filter "Name='llama-server.exe'" | Where-Object { $_.CommandLine -match '--alias loyal-6gb ' } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force }   # Loyal 6GB: Intern starts it again with the next message
  $j = Start-Job { & "$env:USERPROFILE\.lmstudio\bin\lms.exe" unload --all 2>&1 | Out-Null }
  try { (Invoke-RestMethod http://127.0.0.1:11434/api/ps -TimeoutSec 3).models | ForEach-Object {
          Invoke-RestMethod -Method Post http://127.0.0.1:11434/api/generate -TimeoutSec 3 -Body (@{ model = $_.name; keep_alive = 0 } | ConvertTo-Json) | Out-Null } } catch {}
  Wait-Job $j -Timeout 6 | Out-Null; Remove-Job $j -Force
  Start-Sleep 2
  $avail = (Get-Counter '\Memory\Available MBytes').CounterSamples[0].CookedValue / 1024
  if ($avail -lt $LowGB) {
    # Step 2: still starved: end the biggest model process (only LM Studio / Ollama engines, and only if it's big)
    $big = Get-ModelProcesses | Where-Object GB -gt 1.5 | Select-Object -First 1
    if ($big) { Stop-Process -Id $big.Id -Force; Write-Log ("  ended {0} (pid {1}, {2:N1} GB) because RAM was still {3:N2} GB after unloading" -f $big.Name, $big.Id, $big.GB, $avail) }
  }
  Write-Log ("  free RAM now {0:N2} GB" -f ((Get-Counter '\Memory\Available MBytes').CounterSamples[0].CookedValue / 1024))
  Start-Job -ScriptBlock $Notify -ArgumentList "Unloaded the AI model to keep Windows from freezing ($reason). You can turn this off with the shield button in Intern." | Out-Null
}

Write-Log "started (critical<$CriticalGB GB; low<$LowGB GB + thrash>$ThrashMBps MB/s for ${ThrashSecs}s; commit>$CommitPct%; stall>${StallSecs}s)"
# Performance counters read directly (much cheaper than Get-Counter), so the guard can check 4 times a second when
# memory is low: a model can eat the last GB in under a second.
$cAvail  = New-Object Diagnostics.PerformanceCounter('Memory', 'Available MBytes')
$cFaults = New-Object Diagnostics.PerformanceCounter('Memory', 'Pages Input/sec')
$cCommit = New-Object Diagnostics.PerformanceCounter('Memory', '% Committed Bytes In Use')
$null = $cFaults.NextValue(); $null = $cCommit.NextValue()
$thrashSince = $null; $stalls = 0; $last = Get-Date; $quietUntil = Get-Date; $lastStatus = Get-Date '2000-01-01'; $wasOn = $null; $lastOnCheck = Get-Date '2000-01-01'; $on = $true
$interval = 1.0
while ($true) {
  Start-Sleep -Milliseconds ([int]($interval * 1000))
  $avail  = $cAvail.NextValue() / 1024
  $faults = $cFaults.NextValue() * 4KB / 1MB
  $commit = $cCommit.NextValue()
  $now = Get-Date; $gap = ($now - $last).TotalSeconds; $last = $now
  if (($now - $lastOnCheck).TotalSeconds -ge 1) { $on = Test-GuardOn; $lastOnCheck = $now }
  if ($on -ne $wasOn) { Write-Log $(if ($on) { 'switched ON in Intern' } else { 'switched OFF in Intern: watching only, will not unload anything' }); $wasOn = $on }
  if ($avail -lt $LowGB -and $faults -gt $ThrashMBps) { if (-not $thrashSince) { $thrashSince = $now } } else { $thrashSince = $null }
  $thrash = if ($thrashSince) { [int]($now - $thrashSince).TotalSeconds } else { 0 }
  $stalls = if ($gap -gt ($interval + $StallSecs - 1) -and $avail -lt 2) { $stalls + 1 } else { 0 }
  $interval = if ($avail -lt 2) { 0.25 } else { 1.0 }   # watch closely when memory is low
  if (($now - $lastStatus).TotalSeconds -ge $(if ($avail -lt 2) { 1 } else { 60 })) {
    Write-Log ("free {0:N2} GB | disk reads {1:N0} MB/s | commit {2:N0}% | loop {3:N2}s{4}" -f $avail, $faults, $commit, $gap, $(if ($on) { '' } else { ' | OFF' })); $lastStatus = $now }
  if (-not $on -or $now -lt $quietUntil) { continue }   # switched off, or letting Windows settle after a trip
  $reason = $null
  if ($avail -lt $CriticalGB)          { $reason = "free RAM {0:N2} GB" -f $avail }
  elseif ($thrash -ge $ThrashSecs)     { $reason = "thrashing: {0:N2} GB free and {1:N0} MB/s of disk reads for {2}s" -f $avail, $faults, $thrash }
  elseif ($commit -gt $CommitPct)      { $reason = "commit {0:N0}% used" -f $commit }
  elseif ($stalls -ge 2)               { $reason = "system stalling ({0:N1}s per second) with {1:N2} GB free" -f $gap, $avail }
  if ($reason) { Unload-Models $reason; $thrashSince = $null; $stalls = 0; $quietUntil = (Get-Date).AddSeconds(15); $last = Get-Date }
}
