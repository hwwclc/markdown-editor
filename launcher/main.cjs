// 墨笺服务启动器：检测后台服务状态、启动/停止 27840 内部服务与 27841 网关、打开网页
const { app, BrowserWindow, ipcMain, shell } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const { spawn } = require('node:child_process');

const PORT_UPSTREAM = 27840;
const PORT_GATEWAY = 27841;

// 工程根目录：可用环境变量 MOJIAN_DIR 覆盖；默认由启动器自身位置推导（<工程根>/launcher/main.cjs）
const PROJECT_DIR = process.env.MOJIAN_DIR || path.resolve(__dirname, '..');

// 优先使用工程自带的便携 Node（避免系统 PATH 缺失 node/npm）；找不到再回退 PATH
const BUNDLED_NODE = path.join(PROJECT_DIR, 'runtime', 'node', 'node.exe');
const nodeExec = fs.existsSync(BUNDLED_NODE) ? BUNDLED_NODE : 'node';

/** 探测某端口 TCP 是否可连 */
function probePort(port, host = '127.0.0.1') {
  return new Promise((resolve) => {
    const sock = net.createConnection({ port, host });
    let done = false;
    const finish = (up) => {
      if (done) return;
      done = true;
      sock.destroy();
      resolve(up);
    };
    sock.setTimeout(800);
    sock.once('connect', () => finish(true));
    sock.once('timeout', () => finish(false));
    sock.once('error', () => finish(false));
  });
}

/** 取一块非虚拟网卡的 IPv4 作为局域网地址 */
function lanIp() {
  const ifaces = os.networkInterfaces();
  for (const [name, addrs] of Object.entries(ifaces)) {
    if (/vmware|vethernet|loopback|hyper-v|wsl|docker/i.test(name)) continue;
    for (const addr of addrs || []) {
      if (addr.family === 'IPv4' && !addr.internal && !addr.address.startsWith('169.254.')) {
        return addr.address;
      }
    }
  }
  return null;
}

async function getStatus() {
  const [upstream, gateway] = await Promise.all([probePort(PORT_UPSTREAM), probePort(PORT_GATEWAY)]);
  return {
    upstream,
    gateway,
    running: gateway,
    lanIp: lanIp(),
    localUrl: `https://localhost:${PORT_GATEWAY}/`,
    lanUrl: null,
  };
}

/** 子进程环境：把自带 Node 目录加到 PATH 最前，清理 electron-as-node 残留 */
function childEnv() {
  const env = { ...process.env };
  const nodeDir = path.dirname(nodeExec);
  env.PATH = `${nodeDir}${path.delimiter}${env.PATH || ''}`;
  delete env.ELECTRON_RUN_AS_NODE;
  return env;
}

const outLog = path.join(__dirname, 'launcher-out.log');
const errLog = path.join(__dirname, 'launcher-err.log');
let children = [];

/** 用自带 Node 直接拉起脚本，输出追加到启动器日志 */
function spawnNode(scriptRel, args, label) {
  const script = path.join(PROJECT_DIR, scriptRel);
  const child = spawn(nodeExec, [script, ...args], {
    cwd: PROJECT_DIR,
    detached: true,
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
    env: childEnv(),
  });
  const out = fs.createWriteStream(outLog, { flags: 'a' });
  const err = fs.createWriteStream(errLog, { flags: 'a' });
  child.stdout.pipe(out);
  child.stderr.pipe(err);
  child.on('exit', (code) => {
    fs.appendFileSync(errLog, `[${label}] exited code=${code}\n`);
  });
  child.unref();
  children.push(child);
  return child;
}

/** 拉起内部 vite 与对外网关（不再依赖系统 npm） */
function startService() {
  return new Promise((resolve) => {
    spawnNode('scripts/gateway.mjs', [], 'gateway');
    spawnNode('node_modules/vite/bin/vite.js', ['--port', String(PORT_UPSTREAM)], 'vite');

    let tries = 0;
    const timer = setInterval(async () => {
      tries += 1;
      const status = await getStatus();
      if (status.upstream && status.gateway) {
        clearInterval(timer);
        resolve({ ok: true, status });
        return;
      }
      if (tries >= 60) {
        clearInterval(timer);
        resolve({ ok: false, status, error: '启动超时，可查看 launcher-out.log / launcher-err.log' });
      }
    }, 500);
  });
}

/** 结束监听 27840 / 27841 的进程，并回收已跟踪子进程 */
function stopService() {
  return new Promise((resolve) => {
    const ps = `Get-NetTCPConnection -LocalPort ${PORT_UPSTREAM},${PORT_GATEWAY} -State Listen -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }`;
    const { execFile } = require('node:child_process');
    execFile('powershell.exe', ['-NoProfile', '-Command', ps], { windowsHide: true }, async () => {
      for (const child of children) {
        try {
          if (child.pid) process.kill(child.pid);
        } catch {
          /* 已退出忽略 */
        }
      }
      children = [];
      await new Promise((r) => setTimeout(r, 800));
      resolve({ ok: true, status: await getStatus() });
    });
  });
}

let mainWindow = null;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 440,
    height: 560,
    resizable: false,
    title: '墨笺服务启动器',
    backgroundColor: '#faf8f4',
    icon: path.join(PROJECT_DIR, '墨笺.ico'),
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      preload: path.join(__dirname, 'preload.cjs'),
    },
  });

  mainWindow.setMenuBarVisibility(false);
  mainWindow.loadFile(path.join(__dirname, 'index.html'));

  // 定时把最新状态推给界面
  const timer = setInterval(async () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('launcher:status', await getStatus());
    }
  }, 2500);
  mainWindow.on('closed', () => {
    clearInterval(timer);
    mainWindow = null;
  });
}

ipcMain.handle('launcher:status', () => getStatus());
ipcMain.handle('launcher:start', () => startService());
ipcMain.handle('launcher:stop', () => stopService());
ipcMain.handle('launcher:open', (_event, url) => {
  if (typeof url === 'string' && /^https?:\/\//.test(url)) shell.openExternal(url);
});

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
