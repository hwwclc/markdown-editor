# Trust the Mojian certificate for this machine.
# / 把墨笺当前的自签证书装进 Windows 受信任根，并清掉旧版本残留。
# 双击运行，会弹 UAC。

param([switch]$NoSelfElevate)

$cert = Join-Path $PSScriptRoot '..\certs\mojian-ca.crt'
$cert = [System.IO.Path]::GetFullPath($cert)

$isAdmin = (New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())).
  IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)

if (-not $isAdmin) {
  if ($NoSelfElevate) {
    Write-Host 'Administrator rights required.' -ForegroundColor Red
    exit 1
  }
  Start-Process powershell -Verb RunAs -Wait -ArgumentList @(
    '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "`"$PSCommandPath`"", '-NoSelfElevate'
  )
  exit $LASTEXITCODE
}

if (-not (Test-Path -LiteralPath $cert)) {
  Write-Host "Certificate not found: $cert" -ForegroundColor Red
  Write-Host 'Run: node scripts/gen-cert.mjs'
  exit 1
}

$new = New-Object System.Security.Cryptography.X509Certificates.X509Certificate2($cert)
$newThumb = $new.Thumbprint

# 先清掉同名旧证书，避免多张 CN=localhost 堆积
$stores = @('Cert:\LocalMachine\Root', 'Cert:\CurrentUser\Root')
foreach ($store in $stores) {
  Get-ChildItem $store -ErrorAction SilentlyContinue |
    Where-Object { $_.Subject -eq 'CN=localhost' -and $_.Thumbprint -ne $newThumb } |
    ForEach-Object {
      $thumb = $_.Thumbprint
      Remove-Item -LiteralPath $_.PSPath -Force -ErrorAction SilentlyContinue
      Write-Host "removed stale cert $thumb from $store"
    }
}

& certutil.exe -addstore -f ROOT "$cert" | Out-Null
if ($LASTEXITCODE -ne 0) {
  Write-Host 'Failed to add certificate.' -ForegroundColor Red
  exit 1
}

Write-Host ''
Write-Host "Certificate trusted: $newThumb" -ForegroundColor Green
Write-Host 'Restart the browser, then open https://localhost:27841/'
