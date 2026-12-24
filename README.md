# 墨笺 · Markdown 编辑器

一个可以在本机、局域网和桌面端使用的 Markdown 写作工具：左边写，右边看，多账户彼此隔离，还能把单篇文档生成只读链接分享出去。

> 完整的部署、账户、分享、局域网和安全说明在 Wiki：<https://github.com/hwwclc/markdown-editor/wiki>

## 下载

Windows x64 安装包在 [Releases](https://github.com/hwwclc/markdown-editor/releases/latest)：

| 文件 | 说明 |
|---|---|
| `Mojian-Setup-0.1.0.exe` | 安装版，80 MB，向导安装，自带桌面与开始菜单快捷方式 |
| `Mojian-Portable-0.1.0.exe` | 便携版，80 MB，免安装单文件，双击即用 |
| `Mojian-Uninstaller-0.1.0.exe` | 独立卸载工具，44 KB，卸载前自动备份 `data/`，可清掉便携版与残留项（[说明](uninstall/README.md)） |

安装包未做代码签名，Windows 可能提示「未知发布者」，选「更多信息 → 仍要运行」。首次启动会生成 `data/管理员初始密码.txt` 与 `data/注册口令.txt`，登录后请改掉并删除。

卸载：安装版可直接用安装目录里的 `Uninstall 墨笺.exe`，也可以用仓库里的独立卸载工具〔`uninstall/`〕——单文件 exe，能处理便携版、注册表残留和快捷方式残留，卸载前会先把 `data/` 备份到桌面。

## 功能

**写作与预览**

- 左侧文档库 + 中间编辑 + 右侧实时预览，支持「仅编辑 / 分屏 / 仅预览」三种模式
- 支持 Markdown 常用语法、GFM 表格与任务清单、LaTeX 公式（KaTeX）、代码高亮、Mermaid 图表
- 按标题层级生成大纲，点击跳转；支持深浅色主题、专注模式、字数统计
- 常用格式快捷键（加粗、斜体、链接等），导出 `.md` / `.html`

**账户与数据**

- 注册需要注册口令（管理员在后台设置），另可生成一次性邀请码
- 每个账户的文档互相隔离，登录后按账户同步，手机 / 平板在同一 Wi-Fi 下可共用同一份文档
- 普通账户空间上限 1 GiB（按标题 + 正文的 UTF-8 字节数计），管理员不限
- 管理员可查看 / 删除其他账户及其文档，可修改注册口令、生成邀请码

**分享**

- 单篇文档生成只读公开链接，拿到链接的人无需登录即可查看
- 附二维码，手机扫码直接打开；同一篇文档复用同一个链接，可随时收回，收回后原链接失效
- 分享链接指向的是文档当前内容，作者后续修改会同步反映

**三种使用方式**

- 浏览器版：`https://localhost:27841/`
- 局域网版：`https://<本机 IP>:27841/`，同一 Wi-Fi 下的设备可直接访问
- 桌面版：Electron 打的 `墨笺.exe`（安装版 / 便携版），加一个独立的服务启动器

## 技术栈

- 前端：React 19 + TypeScript + Vite 8、Tailwind CSS v4、shadcn/ui、react-markdown（remark-gfm / remark-math / rehype-katex / rehype-highlight）、Mermaid、qrcode.react
- 后端：Vite dev server 中间件（`server/api.ts`），JSON 文件存储，Node 内置 `crypto`（scrypt 加盐哈希）
- 桌面：Electron 33 + electron-builder
- 网关：`scripts/gateway.mjs`，对外 27841 做 TLS 透传 / HTTP 301 跳转

## 快速开始

需要 Node.js 20.19+ 或 22.12+（本项目在 Node 22 上开发验证）。

```bash
npm install
npm run dev          # 启动内部服务（https://127.0.0.1:27840）
```

Windows 上更省事的方式是双击 `启动墨笺.ps1`（或加 `-Silent` 不自动开浏览器），它会：

1. 检查并签发局域网自签证书（`scripts/gen-cert.mjs`）
2. 启动内部 Vite HTTPS 服务（27840，仅回环）
3. 启动对外网关（27841，双栈）

首次访问浏览器会提示证书不受信任，继续访问即可；如需系统级信任，运行 `scripts/install-cert.ps1`（会请求管理员权限，且 Windows 可能弹出确认框）。

首次启动会自动创建管理员账户，初始密码写在 `data/管理员初始密码.txt`；注册口令在首次启动时随机生成，写在 `data/注册口令.txt`（也可在启动前用环境变量 `MOJIAN_REGISTER_PASSCODE` 指定）。两者都请在登录后尽快在菜单里改掉，改完这两个 txt 就可以删掉。

## 常用脚本

| 命令 | 作用 |
| --- | --- |
| `npm run dev` | 起开发服务（Vite，27840） |
| `npm run lint` | 门禁：TypeScript 类型检查 + ESLint |
| `npm run build` | 前端生产构建 |
| `npm run build:desktop` | 桌面版 Web 产物（`dist/desktop-app`） |
| `npm run dist:win` | 打 Windows 安装版 / 便携版 exe（输出到 `release/`） |
| `npm run launcher` | 启动服务启动器（Electron 小窗） |

## 目录结构

```
server/api.ts              # 账户、文档、分享、管理员接口（挂载在 /api）
scripts/gateway.mjs        # 27841 对外网关
scripts/gen-cert.mjs       # 自签证书生成 / 校验
src/pages/HomePage/        # 编辑器主界面（侧边栏 / 编辑区 / 预览 / 大纲）
src/pages/SharePage/       # 公开只读分享页
src/components/ShareDialog.tsx  # 分享弹窗（链接、二维码、收回）
src/lib/auth-store.ts      # 接口封装、会话与账户状态
src/lib/sync-store.ts      # 文档快照同步与配额
src/lib/editor-store.ts    # 本地文档模型与持久化
electron/main.cjs          # 桌面壳（mojian:// 协议加载前端）
launcher/main.cjs          # 服务启动器（探测端口、启停服务、打开页面）
```

## 接口一览

公开：

- `POST /api/auth/register`、`POST /api/auth/login`、`GET /api/auth/ping`
- `GET /api/share/:token` —— 分享页读取，无需登录

登录后：

- `GET /api/auth/me`、`POST /api/auth/logout`、`POST /api/auth/password`
- `GET /api/docs`、`POST /api/docs/sync`
- `GET|PUT|DELETE /api/docs/:docId/share`、`GET /api/me/shares`

管理员：

- `GET /api/admin/users`、`GET /api/admin/users/:id/docs`
- `DELETE /api/admin/users/:id`、`DELETE /api/admin/users/:id/docs/:docId`

## 数据与安全

运行时数据都落在 `data/`，**不纳入版本库**：

| 文件 | 内容 |
| --- | --- |
| `data/users.json` | 账户（密码为 scrypt 加盐哈希，不存明文） |
| `data/sessions.json` | 会话令牌，有效期 30 天 |
| `data/docs/<userId>.json` | 各账户文档快照与删除墓碑 |
| `data/settings.json` | 注册口令、一次性邀请码 |
| `data/shares.json` | 分享记录（token → 账户 / 文档） |
| `data/注册口令.txt` | 首次随机生成的注册口令提示（改完口令可删） |
| `data/管理员初始密码.txt` | 首次随机生成的管理员初始密码（改完密码可删） |

`certs/`（自签证书与私钥）、`runtime/`、`release/`、`dist/`、`node_modules/` 同样不入库，详见 `.gitignore`。

部署到多台机器时注意：分享链接的 token 是随机的 8 位串，只做可读性短链，不具备访问控制强度，敏感内容请勿分享。

## 桌面版打包

```bash
npm run build:desktop
npx electron-builder --win --config electron-builder.yml
```

产物在 `release/`：`墨笺-安装版-x.y.z.exe`（NSIS）与 `墨笺-便携版-x.y.z.exe`。为避免本机权限问题，配置里关闭了签名与 rcedit 改写（`signAndEditExecutable: false`），未签名的 exe 首次运行可能被 SmartScreen 拦一下。

## 已知限制

- 自签证书在手机 / 平板的内置浏览器里通常不被信任，证书警告无法靠装证书消除
- 开发环境下后端是 Vite 中间件，改了 `server/api.ts` 需要重启 dev 服务才生效
- 数据层是 JSON 文件，适合个人或小范围使用，不适合高并发

## 许可证

[MIT](LICENSE) © 2026 hwwclc。可以自由使用、修改、分发，保留版权与许可声明即可。

## 作者与反馈

- 作者 GitHub 主页：<https://github.com/hwwclc>
- 项目仓库：<https://github.com/hwwclc/markdown-editor>
- 问题反馈：<https://github.com/hwwclc/markdown-editor/issues>
- 使用文档（Wiki）：<https://github.com/hwwclc/markdown-editor/wiki>

应用内也有一份「帮助与反馈」页面（`#/help`，桌面版入口在右上角问号按钮与用户菜单里），包含常见问题与解答，以及一个可预填环境信息、直达 GitHub Issues 的反馈表单。
