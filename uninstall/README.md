# 墨笺 独立卸载工具

给墨笺 Markdown 编辑器做一个"脱离安装包"的卸载器：便携版用户、手工删过安装目录但注册表还在、快捷方式残留、想换机器前清理干净，都可以直接用它。

产物：`卸载墨笺.exe`（约 44 KB，单文件，无需 .NET / Node 运行时）。

## 用法

双击 `卸载墨笺.exe`，按提示确认即可。整个过程：

1. 定位安装目录（注册表卸载项 → `%LOCALAPPDATA%\Programs\墨笺` → 安装版 `Program Files` 常见位置）
2. 结束正在运行的墨笺进程
3. 如果存在 `data\`，先问要不要备份到桌面（默认备份）
4. 有官方 `Uninstall 墨笺.exe` 就调用它静默卸载，没有就按目录清理（删不掉时安排重启后删除）
5. 清理桌面/开始菜单里属于墨笺的快捷方式（指向其它程序的同名快捷方式不会动）
6. 删除注册表卸载项、`%APPDATA%\墨笺` 等缓存目录

## 命令行参数

| 参数 | 作用 |
|---|---|
| 无 | 图形向导，逐步确认 |
| `-Silent` | 静默卸载，不弹窗，默认备份数据 |
| `-Silent -NoBackup` | 静默卸载且不备份 `data` |
| `-DryRun` | 只打印将要执行的动作，不做任何修改 |
| `-InstallPath "D:\某处\墨笺"` | 手动指定安装目录 |

例如排查时先看计划：

```powershell
.\卸载墨笺.exe -DryRun
```

## 源码与重新编译

- `uninstall.ps1` —— 卸载逻辑本体（UTF-8 BOM，兼容 Windows PowerShell 5.1）
- `uninstaller.nsi` —— NSIS 封装，把脚本打进单文件 exe
- `app.ico` —— 图标，取自仓库根目录 `墨笺.ico`

重新编译（用 electron-builder 缓存里的 NSIS 即可，不必单独装）：

```powershell
& "$env:LOCALAPPDATA\electron-builder\Cache\nsis\nsis-3.0.4.1\Bin\makensis.exe" uninstall/uninstaller.nsi
```

## 注意

- 装在 `Program Files` 这类需要管理员权限的目录时，请右键"以管理员身份运行"。
- 卸载会删除安装目录（含 `data\` 里的文档）。工具默认先备份到桌面 `墨笺数据备份-时间戳`，备份失败会在日志里写明。
- 日志位置：`%TEMP%\mojian-uninstall-时间戳.log`。
