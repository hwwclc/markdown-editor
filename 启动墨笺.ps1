param([switch]$Silent, [switch]$Lan)

$Port = 27841          # 网关端口（对外）
$UpstreamPort = 27840  # 内部 Vite HTTPS 端口
$ProjectDir = $PSScriptRoot
$CertsDir = Join-Path $ProjectDir 'certs'
$MetaPath = Join-Path $CertsDir 'meta.json'
$CertFile = Join-Path $CertsDir 'mojian-ca.crt'

# 工程自带的便携 Node 目录：优先加入 PATH，避免系统未装 Node 时 npm/node 找不到
$RuntimeNode = Join-Path $ProjectDir 'runtime\node'
if (Test-Path (Join-Path $RuntimeNode 'node.exe')) {
  $env:PATH = "$RuntimeNode;$env:PATH"
}

function Test-Running {
  $conn = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue
  return [bool]$conn
}

function Test-Upstream {
  $conn = Get-NetTCPConnection -LocalPort $UpstreamPort -State Listen -ErrorAction SilentlyContinue
  return [bool]$conn
}

function Stop-Server {
  foreach ($p in @($Port, $UpstreamPort)) {
    $conn = Get-NetTCPConnection -LocalPort $p -State Listen -ErrorAction SilentlyContinue
    if (-not $conn) { continue }
    $conn.OwningProcess | Sort-Object -Unique | ForEach-Object {
      Stop-Process -Id $_ -Force -ErrorAction SilentlyContinue
    }
  }
  for ($i = 0; $i -lt 20; $i++) {
    Start-Sleep -Milliseconds 250
    if (-not (Test-Running) -and -not (Test-Upstream)) { break }
  }
}

function Get-LanIp {
  # 展示用：默认路由所在网卡的 IPv4
  $route = Get-NetRoute -DestinationPrefix '0.0.0.0/0' -ErrorAction SilentlyContinue |
    Sort-Object RouteMetric | Select-Object -First 1
  if ($route) {
    $ip = Get-NetIPAddress -AddressFamily IPv4 -InterfaceIndex $route.ifIndex -ErrorAction SilentlyContinue |
      Where-Object { $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*' } |
      Select-Object -First 1
    if ($ip) { return $ip.IPAddress }
  }
  $fallback = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
    Where-Object { $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*' } |
    Where-Object { $_.InterfaceAlias -notlike 'VMware*' -and $_.InterfaceAlias -notlike 'vEthernet*' } |
    Select-Object -First 1
  if ($fallback) { return $fallback.IPAddress }
  return $null
}

function Sync-Certificate {
  # 用 gen-cert.mjs --check 作为唯一判定口径：0=匹配，1=需重签，2=缺失
  Push-Location $ProjectDir
  try {
    & node "scripts\gen-cert.mjs" --check | Out-Null
    $state = $LASTEXITCODE
  } finally {
    Pop-Location
  }

  if ($state -eq 0) { return $false }

  Push-Location $ProjectDir
  try {
    & node "scripts\gen-cert.mjs" | Out-Null
  } finally {
    Pop-Location
  }

  # Windows 在程序化写根存储时会强制弹确认框，因此这里只重签，不自动信任。
  Write-Host '  网络地址已变化，已重新签发证书' -ForegroundColor Yellow
  Write-Host '  如浏览器提示证书不安全：运行 scripts\install-cert.ps1（会请求管理员权限）' -ForegroundColor Yellow
  return $true
}

$renewed = Sync-Certificate
if ($renewed -and ((Test-Running) -or (Test-Upstream))) { Stop-Server }

# 1) 内部 Vite（HTTPS，仅回环）
if (-not (Test-Upstream)) {
  Start-Process -FilePath "cmd.exe" `
    -ArgumentList "/c", "npm run dev -- --port $UpstreamPort > dev-server.log 2>&1" `
    -WorkingDirectory $ProjectDir -WindowStyle Hidden

  for ($i = 0; $i -lt 100; $i++) {
    Start-Sleep -Milliseconds 500
    if (Test-Upstream) { break }
  }
}

# 2) 对外网关（27841：TLS 透传 / HTTP 跳转）
if (-not (Test-Running)) {
  Start-Process -FilePath "cmd.exe" `
    -ArgumentList "/c", "node scripts\gateway.mjs > gateway.log 2>&1" `
    -WorkingDirectory $ProjectDir -WindowStyle Hidden

  for ($i = 0; $i -lt 40; $i++) {
    Start-Sleep -Milliseconds 250
    if (Test-Running) { break }
  }
}

$lanIp = Get-LanIp

if (-not $Silent) {
  if ($Lan -and $lanIp) {
    Start-Process "https://${lanIp}:$Port/"
  } else {
    Start-Process "https://localhost:$Port/"
  }
}

Write-Host ""
Write-Host "  本机访问   https://localhost:$Port/"
if ($lanIp) {
  Write-Host "  局域网访问 https://${lanIp}:$Port/" -ForegroundColor Green
  Write-Host "  （同一 Wi-Fi 下的设备可直接打开；首次会提示证书不受信任，选择继续访问即可）"
} else {
  Write-Host "  未检测到局域网 IP" -ForegroundColor Yellow
}
Write-Host ""
