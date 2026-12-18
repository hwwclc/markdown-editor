const { app, BrowserWindow, Menu, shell, protocol, net, session } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');

const APP_ROOT = path.join(__dirname, '..', 'dist', 'desktop-app');

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'mojian',
    privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true },
  },
]);

function resolveInRoot(relativePath) {
  const target = path.join(APP_ROOT, relativePath);
  const normalizedRoot = path.resolve(APP_ROOT) + path.sep;
  if (!path.resolve(target).startsWith(normalizedRoot)) {
    return null;
  }
  return target;
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 960,
    minHeight: 600,
    backgroundColor: '#faf8f4',
    title: '墨笺 · Markdown 编辑器',
    icon: path.join(__dirname, '..', '墨笺.ico'),
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  if (process.env.MD_SMOKE_TEST === '1') {
    const logPath = path.join(__dirname, '..', 'electron-smoke.log');
    win.webContents.on('console-message', (_event, level, message) => {
      fs.appendFileSync(logPath, `[console:${level}] ${message}\n`);
    });
    win.webContents.once('did-finish-load', async () => {
      try {
        // 等同步探测/渲染稳定后再取样
        await new Promise((resolve) => setTimeout(resolve, 4500));
        const text = await win.webContents.executeJavaScript('document.body.innerText.slice(0, 600)');
        fs.writeFileSync(logPath, `TEXT:${text}\n`, { flag: 'a' });
        // 验证渲染进程能否连到本机服务（自签证书放行 + 跨源）
        const ping = await win.webContents.executeJavaScript(
          "fetch('https://localhost:27841/api/auth/ping', { signal: AbortSignal.timeout(5000) })" +
            ".then((r) => `${r.status} ${r.statusText}`)" +
            ".catch((e) => `FETCH_FAIL ${e.message}`)",
        );
        fs.appendFileSync(logPath, `PING:${ping}\n`);
      } catch (err) {
        fs.appendFileSync(logPath, `ERROR:${String(err)}\n`);
      } finally {
        app.quit();
      }
    });
  }

  win.loadURL('mojian://local/');
}

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);

  // 本机墨笺服务用自签证书，仅对 localhost / 127.0.0.1 放行，其他站点仍走系统校验
  session.defaultSession.setCertificateVerifyProc((request, callback) => {
    const host = String(request.hostname || '').toLowerCase();
    if (host === 'localhost' || host === '127.0.0.1') {
      callback(0);
      return;
    }
    callback(-3);
  });

  protocol.handle('mojian', (request) => {
    const url = new URL(request.url);
    const rel = decodeURIComponent(url.pathname).replace(/^\/+/, '') || 'index.html';
    const filePath = resolveInRoot(rel);
    if (!filePath) {
      return new Response('Not found', { status: 404 });
    }
    return net.fetch(pathToFileURL(filePath).toString());
  });

  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

