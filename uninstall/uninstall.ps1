<#
  墨笺 Markdown 编辑器 —— 独立卸载工具（核心逻辑）

  行为：
    1. 定位安装目录（注册表卸载项 → 默认目录 → 脚本所在目录）
    2. 结束正在运行的墨笺进程
    3. data\ 用户文档默认备份到桌面，再删除，避免误伤
    4. 优先调用安装版自带的 Uninstall 墨笺.exe，缺失时按目录清理
    5. 清理桌面/开始菜单快捷方式、注册表卸载项、应用缓存
    6. 删除失败的残留会在下次重启时删除

  参数：
    -DryRun      只打印将要做什么，不做任何修改
    -Silent      静默执行（不弹窗；默认备份数据）
    -NoBackup    不备份 data 目录
    -InstallPath 手动指定安装目录
#>
[CmdletBinding()]
param(
    [switch]$DryRun,
    [switch]$Silent,
    [switch]$NoBackup,
    [string]$InstallPath
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms | Out-Null
Add-Type -AssemblyName System.Drawing | Out-Null

$AppName     = '墨笺'
$AppId       = 'com.mojian.markdown'
$LogPath     = Join-Path $env:TEMP ('mojian-uninstall-{0}.log' -f (Get-Date -Format 'yyyyMMdd-HHmmss'))

function Write-Log {
    param([string]$Text)
    $line = '[{0}] {1}' -f (Get-Date -Format 'HH:mm:ss'), $Text
    try { Add-Content -LiteralPath $LogPath -Value $line -Encoding UTF8 } catch { }
    Write-Host $line
}

function Show-Dialog {
    param([string]$Text, [string]$Title = '卸载墨笺', [string]$Buttons = 'OK', [string]$Icon = 'Information')
    if ($Silent -or $DryRun) { Write-Host "[$Title] $Text"; return }
    $b = [System.Windows.Forms.MessageBoxButtons]::$Buttons
    $i = [System.Windows.Forms.MessageBoxIcon]::$Icon
    [System.Windows.Forms.MessageBox]::Show($Text, $Title, $b, $i) | Out-Null
}

function Confirm-Dialog {
    param([string]$Text, [string]$Title = '卸载墨笺')
    if ($Silent) { return $true }
    if ($DryRun) { Write-Host "[确认] $Text"; return $false }
    $r = [System.Windows.Forms.MessageBox]::Show($Text, $Title,
        [System.Windows.Forms.MessageBoxButtons]::YesNo,
        [System.Windows.Forms.MessageBoxIcon]::Question,
        [System.Windows.Forms.MessageBoxDefaultButton]::Button2)
    return ($r -eq [System.Windows.Forms.DialogResult]::Yes)
}

function Get-MojianRegistryEntries {
    $roots = @(
        'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall',
        'HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall',
        'HKLM:\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall'
    )
    $found = @()
    foreach ($root in $roots) {
        if (-not (Test-Path $root)) { continue }
        foreach ($key in (Get-ChildItem $root -ErrorAction SilentlyContinue)) {
            $p = Get-ItemProperty -LiteralPath $key.PSPath -ErrorAction SilentlyContinue
            if (-not $p) { continue }
            $name = [string]$p.DisplayName
            $hit = ($name -match '墨笺' -or $name -match 'Mojian' -or $key.PSChildName -match 'com\.mojian')
            if ($hit) {
                $found += [pscustomobject]@{
                    KeyPath        = $key.PSPath
                    KeyName        = $key.PSChildName
                    DisplayName    = $name
                    InstallLocation= [string]$p.InstallLocation
                    UninstallString= [string]$p.UninstallString
                }
            }
        }
    }
    return $found
}

function Resolve-InstallDir {
    param($Entries)

    $candidates = New-Object System.Collections.Generic.List[string]
    if ($InstallPath) { $candidates.Add($InstallPath) }

    foreach ($e in $Entries) {
        if ($e.InstallLocation) { $candidates.Add(($e.InstallLocation.Trim('"', ' '))) }
        $us = $e.UninstallString
        if ($us) {
            $path = $us
            $m = [regex]::Match($us, '^\s*"([^"]+)"')
            if ($m.Success) { $path = $m.Groups[1].Value }
            else { $path = ($us -split '\s+')[0] }
            if ($path) { $candidates.Add((Split-Path -Parent $path)) }
        }
    }

    $candidates.Add((Join-Path $env:LOCALAPPDATA 'Programs\墨笺'))
    $candidates.Add((Join-Path $env:ProgramFiles '墨笺'))
    $candidates.Add((Join-Path ${env:ProgramFiles(x86)} '墨笺'))
    if ($PSScriptRoot) { $candidates.Add($PSScriptRoot) }

    # 只认真正装着墨笺的目录：必须有 墨笺.exe 或 resources\app.asar，
    # 避免把注册表残留或脚本所在目录当成安装目录误删
    foreach ($c in $candidates) {
        if (-not $c) { continue }
        $exe = Join-Path $c '墨笺.exe'
        $asar = Join-Path $c 'resources\app.asar'
        if ((Test-Path -LiteralPath $exe) -or (Test-Path -LiteralPath $asar)) {
            return (Resolve-Path -LiteralPath $c).Path
        }
    }
    return $null
}

function Stop-MojianProcesses {
    param([string]$Dir)
    $killed = @()
    $selfNames = @('uninstall-mojian', '卸载墨笺', 'powershell', 'pwsh')   # 不要把卸载器自己和它的宿主进程杀掉
    foreach ($p in (Get-Process -ErrorAction SilentlyContinue | Where-Object {
                $_.ProcessName -eq $AppName
            })) {
        if ($p.Id -eq $PID -or $selfNames -contains $p.ProcessName) { continue }
        try { $killed += $p.ProcessName; Stop-Process -Id $p.Id -Force -ErrorAction Stop } catch { }
    }
    if ($Dir) {
        foreach ($p in (Get-Process -ErrorAction SilentlyContinue | Where-Object {
                    try { $_.Path -and $_.Path.StartsWith($Dir, [StringComparison]::OrdinalIgnoreCase) } catch { $false }
                })) {
            if ($p.Id -eq $PID -or $selfNames -contains $p.ProcessName) { continue }
            try { $killed += ("{0} ({1})" -f $p.ProcessName, $p.Id); Stop-Process -Id $p.Id -Force -ErrorAction Stop } catch { }
        }
    }
    if ($killed.Count -gt 0) { Write-Log ("已结束进程: " + (($killed | Sort-Object -Unique) -join ', ')) }
    else { Write-Log '没有正在运行的墨笺进程' }
}

function Backup-DataDir {
    param([string]$Dir)
    $data = Join-Path $Dir 'data'
    if (-not (Test-Path -LiteralPath $data)) { Write-Log '未发现 data 目录，无需备份'; return $null }
    $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
    $base  = [Environment]::GetFolderPath('Desktop')
    if (-not $base -or -not (Test-Path -LiteralPath $base)) { $base = [Environment]::GetFolderPath('MyDocuments') }
    $dest = Join-Path $base ('墨笺数据备份-' + $stamp)
    if ($DryRun) { Write-Log "将把 data 备份到: $dest"; return $dest }
    New-Item -ItemType Directory -Path $dest -Force | Out-Null
    Copy-Item -Path (Join-Path $data '*') -Destination $dest -Recurse -Force -ErrorAction SilentlyContinue
    $count = (Get-ChildItem -LiteralPath $dest -Recurse -File -ErrorAction SilentlyContinue | Measure-Object).Count
    Write-Log ("已备份 data（{0} 个文件）到: {1}" -f $count, $dest)
    return $dest
}

function Remove-InstallDir {
    param([string]$Dir, $Entry)
    $official = Join-Path $Dir 'Uninstall 墨笺.exe'
    if (Test-Path -LiteralPath $official) {
        Write-Log "调用官方卸载器: $official"
        if ($DryRun) { return }
        try {
            $p = Start-Process -FilePath $official -ArgumentList '/S' -PassThru -Wait -ErrorAction Stop
            Write-Log ("官方卸载器退出码: {0}" -f $p.ExitCode)
        } catch {
            Write-Log ("官方卸载器执行失败: " + $_.Exception.Message)
        }
        Start-Sleep -Seconds 2
        if (-not (Test-Path -LiteralPath $Dir)) { Write-Log '安装目录已由官方卸载器移除'; return }
        Write-Log '官方卸载器未清空目录，继续手动清理'
    }

    if ($DryRun) { Write-Log "将删除目录: $Dir"; return }
    for ($i = 1; $i -le 3; $i++) {
        try {
            Remove-Item -LiteralPath $Dir -Recurse -Force -ErrorAction Stop
            Write-Log "已删除目录: $Dir"
            return
        } catch {
            Write-Log ("删除失败（第 {0} 次）: {1}" -f $i, $_.Exception.Message)
            Start-Sleep -Milliseconds 800
        }
    }
    # 仍失败：交给重启时的系统命令删除
    $cmd = '/c ping -n 4 127.0.0.1 >nul & rd /s /q "{0}"' -f $Dir
    Start-Process -FilePath $env:ComSpec -ArgumentList $cmd -WindowStyle Hidden | Out-Null
    Write-Log "目录被占用，已安排在后台删除: $Dir"
}

function Get-ShortcutTarget {
    param([string]$Path)
    try {
        $sh = New-Object -ComObject WScript.Shell
        $lnk = $sh.CreateShortcut($Path)
        return [string]$lnk.TargetPath
    } catch { return '' }
}

function Test-ShortcutOwnedByApp {
    <# 判定某个快捷方式是否属于墨笺：
       1. 指向安装目录内 → 是
       2. 目标已不存在（指向已删的旧安装目录）→ 视为残留
       3. 指向别处仍有效 → 不是，保留  #>
    param([string]$LnkPath, [string]$Dir)
    $target = Get-ShortcutTarget -Path $LnkPath
    if (-not $target) { return $false }
    if ($Dir -and $target.StartsWith($Dir, [StringComparison]::OrdinalIgnoreCase)) { return $true }
    if (-not (Test-Path -LiteralPath $target)) { return $true }
    return $false
}

function Remove-Shortcuts {
    param([string]$Dir)
    $desktop = [Environment]::GetFolderPath('Desktop')
    $commonDesktop = [Environment]::GetFolderPath('CommonDesktopDirectory')
    $startMenu = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs'
    $commonStart = Join-Path $env:ProgramData 'Microsoft\Windows\Start Menu\Programs'

    $removed = 0
    $kept = 0

    $lnkDirs = @($desktop, $commonDesktop) | Where-Object { $_ -and (Test-Path -LiteralPath $_) }
    foreach ($d in $lnkDirs) {
        Get-ChildItem -LiteralPath $d -Filter '*.lnk' -ErrorAction SilentlyContinue |
            Where-Object { $_.BaseName -match '墨笺|Mojian' } |
            ForEach-Object {
                if (Test-ShortcutOwnedByApp -LnkPath $_.FullName -Dir $Dir) {
                    if ($DryRun) { Write-Log "将删除快捷方式: $($_.FullName)" }
                    else {
                        try { Remove-Item -LiteralPath $_.FullName -Force -ErrorAction Stop; $removed++ }
                        catch { Write-Log "快捷方式删除失败: $($_.FullName)" }
                    }
                } else {
                    $kept++
                    Write-Log "保留快捷方式（指向其它程序）: $($_.FullName)"
                }
            }
    }

    foreach ($root in @($startMenu, $commonStart)) {
        if (-not $root -or -not (Test-Path $root)) { continue }
        foreach ($item in (Get-ChildItem -LiteralPath $root -ErrorAction SilentlyContinue | Where-Object { $_.Name -match '墨笺|Mojian' })) {
            $lnks = @()
            if ($item.PSIsContainer) { $lnks = @(Get-ChildItem -LiteralPath $item.FullName -Filter '*.lnk' -Recurse -ErrorAction SilentlyContinue) }
            elseif ($item.Extension -eq '.lnk') { $lnks = @($item) }

            $owned = @($lnks | Where-Object { Test-ShortcutOwnedByApp -LnkPath $_.FullName -Dir $Dir })
            if ($owned.Count -eq 0) { $kept++; Write-Log "保留开始菜单项: $($item.FullName)"; continue }

            if ($DryRun) { Write-Log "将删除开始菜单项: $($item.FullName)"; continue }
            try { Remove-Item -LiteralPath $item.FullName -Recurse -Force -ErrorAction Stop; $removed++ }
            catch { Write-Log "开始菜单清理失败: $($item.FullName)" }
        }
    }

    if (-not $DryRun) { Write-Log ("快捷方式/开始菜单：已清理 {0} 个，保留 {1} 个" -f $removed, $kept) }
}

function Remove-RegistryEntries {
    param($Entries)
    foreach ($e in $Entries) {
        if ($DryRun) { Write-Log "将删除注册表项: $($e.KeyPath)" ; continue }
        try { Remove-Item -LiteralPath $e.KeyPath -Recurse -Force -ErrorAction Stop; Write-Log "已删除注册表项: $($e.KeyName)" }
        catch { Write-Log ("注册表项删除失败: {0} - {1}" -f $e.KeyName, $_.Exception.Message) }
    }
}

function Remove-AppCaches {
    $caches = @(
        (Join-Path $env:APPDATA '墨笺'),
        (Join-Path $env:LOCALAPPDATA '墨笺')
    )
    foreach ($c in $caches) {
        if (-not (Test-Path -LiteralPath $c)) { continue }
        if ($DryRun) { Write-Log "将删除缓存目录: $c"; continue }
        try { Remove-Item -LiteralPath $c -Recurse -Force -ErrorAction Stop; Write-Log "已删除缓存目录: $c" }
        catch { Write-Log ("缓存目录删除失败: {0} - {1}" -f $c, $_.Exception.Message) }
    }
}

# ---------------- 主流程 ----------------

try {
    Write-Log '墨笺卸载工具启动'
    $entries = @(Get-MojianRegistryEntries)
    Write-Log ("发现卸载注册项: {0} 个" -f $entries.Count)

    $dir = Resolve-InstallDir -Entries $entries
    if (-not $dir) {
        if ($entries.Count -gt 0 -or $DryRun) {
            Write-Log '未找到安装目录，仅清理注册表与快捷方式残留'
        } else {
            Show-Dialog '没有找到墨笺的安装目录，可能已经卸载过了。' '卸载墨笺' 'OK' 'Information'
            exit 2
        }
    } else {
        Write-Log "安装目录: $dir"
    }

    if ($DryRun) {
        Write-Log '--- 预演模式，不做任何修改 ---'
    } else {
        $tip = if ($dir) { "将卸载墨笺：`n$dir`n`n继续吗？" } else { '未找到安装目录，将只清理注册表、快捷方式和缓存。继续吗？' }
        if (-not (Confirm-Dialog $tip)) {
            Write-Log '用户取消卸载'
            exit 1
        }
    }

    $hasData = $false
    if ($dir) { $hasData = Test-Path -LiteralPath (Join-Path $dir 'data') }
    $backup = $null
    if ($hasData -and -not $NoBackup) {
        $doBackup = $true
        if (-not $Silent -and -not $DryRun) {
            $doBackup = Confirm-Dialog "检测到 data 目录（包含你的文档数据）。`n`n卸载会删除它。`n是否先备份一份到桌面？" '备份数据'
        }
        if ($doBackup) { $backup = Backup-DataDir $dir }
    } elseif ($hasData -and $NoBackup) {
        Write-Log '按参数要求不备份 data 目录'
    }

    if ($dir) {
        Stop-MojianProcesses -Dir $dir
        Remove-InstallDir -Dir $dir -Entry $entries
    } else {
        Stop-MojianProcesses -Dir $null
    }

    Remove-Shortcuts -Dir $dir
    Remove-RegistryEntries -Entries $entries
    if ($dir -or $entries.Count -gt 0) { Remove-AppCaches }
    else { Write-Log '未发现安装痕迹，跳过缓存目录清理' }

    $msg = '墨笺已卸载完成。'
    if ($backup) { $msg += "`n`n数据已备份到：`n$backup" }
    $msg += "`n`n日志：$LogPath"
    Write-Log '卸载完成'
    if ($DryRun) { Write-Host $msg; exit 0 }
    Show-Dialog $msg '卸载墨笺' 'OK' 'Information'
    exit 0
}
catch {
    $err = $_.Exception.Message
    Write-Log ("出错: $err")
    if (-not $DryRun) { Show-Dialog ("卸载过程中出错：`n$err`n`n日志：$LogPath") '卸载墨笺' 'OK' 'Error' }
    exit 3
}
