# Bike Surgeon shop server on Windows 11 (Sam 16 Dec: the PC keeps Windows and its own files). What it does:
#  1. Windows' own Linux (WSL2) with its own Linux named BikeSurgeon (the ERP, MySQL and the panels run there; nothing of
#     Windows is changed or deleted). A restart may be asked once; after it, this installer goes on by itself.
#  2. The other shop PCs can reach it on the LAN (port 3022 only), the PC does not sleep while plugged in.
#  3. It starts by itself when the PC is switched on (no one needs to open anything).
#  4. bs-shop setup inside: the key line for the online server (also on the Desktop), then today's copy of the data.
$ErrorActionPreference = 'Stop'
$Raw = 'https://raw.githubusercontent.com/samkhazi/bike-pharma-app/refs/heads/claude/project-thread-h8veno/bike-surgeon-erp/shop-server'
$Distro = 'BikeSurgeon'
$Task = 'Bike Surgeon Shop Server'
function Say($t) { Write-Host $t -ForegroundColor Yellow }

# administrator rights (asked once)
$me = [Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()
if (-not $me.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
  Start-Process powershell -Verb RunAs -ArgumentList "-NoProfile -ExecutionPolicy Bypass -File `"$PSCommandPath`""; exit
}
$cv = Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion'; $build = [int]$cv.CurrentBuild
Say "This PC: Windows build $build ($($cv.DisplayVersion)), RAM $([math]::Round((Get-CimInstance Win32_ComputerSystem).TotalPhysicalMemory/1GB)) GB"
if ($build -lt 22621) { Say "This needs Windows 11 22H2 or newer (this PC: build $build). Run Windows Update first."; exit 1 }

# 1. WSL itself (once; a restart, then this goes on by itself)
& wsl.exe --status *> $null
if ($LASTEXITCODE -ne 0) {
  Say '== Installing Windows Subsystem for Linux (one time)'
  & wsl.exe --install --no-distribution
  Set-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\RunOnce' 'BikeSurgeonShop' "powershell -NoProfile -ExecutionPolicy Bypass -File `"$PSCommandPath`""
  Say 'Restart the PC now. After the restart this installer opens again by itself.'
  Read-Host 'Press Enter to restart'; Restart-Computer -Force; exit
}
& wsl.exe --update *> $null

# the Linux settings: same network as Windows (the shop PCs reach it at this PC's address), never stops by itself
$cfg = Join-Path $env:USERPROFILE '.wslconfig'
$want = "[wsl2]`r`nnetworkingMode=mirrored`r`nvmIdleTimeout=-1`r`nfirewall=true`r`n"
if (-not (Test-Path $cfg) -or -not (Select-String -Path $cfg -Pattern 'networkingMode=mirrored' -Quiet)) {
  if (Test-Path $cfg) { Copy-Item $cfg "$cfg.before-bike-surgeon" -Force }
  Set-Content -Path $cfg -Value $want -Encoding ASCII
  & wsl.exe --shutdown
}

# 2. LAN: port 3022 (the Bike Surgeon app on the counter PCs), the PC never sleeps on power
New-NetFirewallRule -DisplayName 'Bike Surgeon shop server' -Direction Inbound -Protocol TCP -LocalPort 3022 -Action Allow -Profile Any -ErrorAction SilentlyContinue | Out-Null
try { New-NetFirewallHyperVRule -Name 'BikeSurgeonShop3022' -DisplayName 'Bike Surgeon shop server' -Direction Inbound -VMCreatorId '{40E0AC32-46A5-438A-A0B2-2B479E8F2E90}' -Protocol TCP -LocalPorts 3022 -ErrorAction SilentlyContinue | Out-Null } catch {}
& powercfg.exe /change standby-timeout-ac 0; & powercfg.exe /change hibernate-timeout-ac 0

# 3. its own Linux (Ubuntu 24.04, named BikeSurgeon)
$have = (& wsl.exe --list --quiet) -replace "`0", '' | ForEach-Object { $_.Trim() }
if ($have -notcontains $Distro) {
  Say '== Installing the shop server Linux (a few minutes)'
  & wsl.exe --install -d Ubuntu-24.04 --name $Distro --no-launch
  if ($LASTEXITCODE -ne 0) { Say 'Could not install Ubuntu 24.04 (internet on? Microsoft Store allowed?). Run this installer again.'; exit 1 }
}
& wsl.exe -d $Distro -u root -- bash -c "printf '[boot]\nsystemd=true\n[user]\ndefault=root\n[interop]\nappendWindowsPath=false\n' > /etc/wsl.conf"
& wsl.exe --terminate $Distro

# 4. starts with the PC: the Linux runs as long as Windows runs (also before anyone signs in)
$act = New-ScheduledTaskAction -Execute 'conhost.exe' -Argument "--headless wsl.exe -d $Distro -u root -- bash -c `"exec sleep infinity`""
$set = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit 0 -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) -MultipleInstances IgnoreNew
# at start-up (before anyone signs in), and again at sign-in in case Windows does not allow the first way on this PC
$u = "$env:USERDOMAIN\$env:USERNAME"
Register-ScheduledTask -TaskName $Task -Action $act -Trigger (New-ScheduledTaskTrigger -AtStartup) -Settings $set -Force `
  -Principal (New-ScheduledTaskPrincipal -UserId $u -LogonType S4U -RunLevel Highest) | Out-Null
Register-ScheduledTask -TaskName "$Task (sign-in)" -Action $act -Trigger (New-ScheduledTaskTrigger -AtLogOn -User $u) -Settings $set -Force `
  -Principal (New-ScheduledTaskPrincipal -UserId $u -LogonType Interactive -RunLevel Highest) | Out-Null
Start-ScheduledTask -TaskName "$Task (sign-in)"

# 5. the setup inside (the key line goes to the Desktop too)
$desk = [Environment]::GetFolderPath('Desktop')
$keyWin = Join-Path $desk 'Bike Surgeon shop key.txt'
$keyLin = (& wsl.exe -d $Distro -u root -- wslpath -u "$keyWin").Trim()
Say '== Setting up the shop server (this window shows each step)'
& wsl.exe -d $Distro -u root -- bash -c "curl -fsSL '$Raw/shop/bs-shop.sh' -o /usr/local/bin/bs-shop && chmod 755 /usr/local/bin/bs-shop && BS_KEY_FILE='$keyLin' bs-shop setup"

# a Desktop icon: is everything running
$st = Join-Path $desk 'Bike Surgeon shop server status.cmd'
Set-Content -Path $st -Encoding ASCII -Value "@echo off`r`nwsl.exe -d $Distro -u root -- bs-shop status`r`npause`r`n"
$ip = (Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.PrefixOrigin -in 'Dhcp','Manual' -and $_.IPAddress -notlike '169.*' } | Select-Object -First 1).IPAddress
Say ''
Say "Shop server address for the Bike Surgeon app: $ip  (the app finds it by itself on the LAN)"
Say 'Tip: in the router, give this PC a fixed address (DHCP reservation), so it never changes.'
