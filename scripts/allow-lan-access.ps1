# Mojian Markdown Editor - LAN access script / 墨笺 局域网访问放行脚本
# Adds a Windows Firewall inbound rule allowing ONLY TCP 27841 (Mojian browser edition port).
# Does not change network profile type, does not touch any other firewall rule.
# Usage: double-click, or run `powershell -File allow-lan-access.ps1`; a UAC prompt will appear.

param([switch]$NoSelfElevate)

$Port = 27841
$RuleName = 'MojianMD Lan 27841'

$isAdmin = (New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())).
  IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)

if (-not $isAdmin) {
  if ($NoSelfElevate) {
    Write-Host 'Administrator rights required. Right-click -> Run as administrator.' -ForegroundColor Red
    exit 1
  }
  Write-Host 'Requesting administrator rights (UAC)...'
  $self = $PSCommandPath
  Start-Process powershell -Verb RunAs -Wait -ArgumentList @(
    '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "`"$self`"", '-NoSelfElevate'
  )
  exit $LASTEXITCODE
}

$netsh = Join-Path $env:SystemRoot 'System32\netsh.exe'

& $netsh advfirewall firewall show rule name="$RuleName" | Out-Null
if ($LASTEXITCODE -eq 0) {
  & $netsh advfirewall firewall set rule name="$RuleName" new enable=yes profile=any action=allow | Out-Null
  Write-Host "Rule already exists, ensured enabled: $RuleName"
} else {
  & $netsh advfirewall firewall add rule name="$RuleName" dir=in action=allow `
      protocol=TCP localport=$Port profile=any `
      description="Mojian Markdown editor LAN access (TCP $Port)" | Out-Null
  Write-Host "Rule added: $RuleName (inbound TCP $Port, allow)"
}

& $netsh advfirewall firewall show rule name="$RuleName"

$ip = (Get-NetIPAddress -AddressFamily IPv4 |
  Where-Object { $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*' } |
  Where-Object { (Get-NetRoute -DestinationPrefix '0.0.0.0/0' -ErrorAction SilentlyContinue).NextHop -and $_.InterfaceAlias -notlike 'VMware*' -and $_.InterfaceAlias -notlike 'vEthernet*' } |
  Select-Object -First 1).IPAddress
if ($ip) {
  Write-Host ""
  Write-Host "LAN URL: http://${ip}:${Port}/" -ForegroundColor Green
  Write-Host "Same Wi-Fi devices can open the URL above."
}
