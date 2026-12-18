const $ = (id) => document.getElementById(id);

let busy = false;
let lastStatus = null;

function render(status) {
  lastStatus = status;
  const running = !!status.running;

  $('dot').classList.toggle('on', running);
  $('statusText').textContent = running ? '服务运行中' : '服务未启动';
  $('statusHint').textContent = running
    ? '后台服务已就绪，可在浏览器中打开页面'
    : '启动后同一 Wi-Fi 下的设备也能访问';

  const up = $('upState');
  up.textContent = status.upstream ? '运行中' : '未运行';
  up.className = 'state ' + (status.upstream ? 'up' : 'down');

  const gw = $('gwState');
  gw.textContent = status.gateway ? '运行中' : '未运行';
  gw.className = 'state ' + (status.gateway ? 'up' : 'down');

  const localUrl = status.localUrl || 'https://localhost:27841/';
  $('localUrl').textContent = localUrl;

  const lanBox = $('lanUrl');
  const openLan = $('openLan');
  if (status.lanIp) {
    const lanUrl = `https://${status.lanIp}:27841/`;
    lanBox.textContent = lanUrl;
    lanBox.classList.remove('empty');
    openLan.disabled = false;
    lanBox.dataset.url = lanUrl;
  } else {
    lanBox.textContent = '未检测到局域网地址';
    lanBox.classList.add('empty');
    openLan.disabled = true;
    delete lanBox.dataset.url;
  }

  $('openLocal').disabled = !running;
  $('btnStart').disabled = busy || running;
  $('btnStop').disabled = busy || !running;
}

function setMessage(text, kind) {
  const el = $('message');
  el.textContent = text || '';
  el.className = 'message' + (kind ? ' ' + kind : '');
}

function setBusy(value, busyText) {
  busy = value;
  $('btnStart').disabled = value;
  $('btnStop').disabled = value;
  if (value) setMessage(busyText || '请稍候…');
}

$('btnStart').addEventListener('click', async () => {
  if (busy) return;
  setBusy(true, '正在启动服务…');
  const res = await window.launcher.start();
  setBusy(false);
  if (res.ok) {
    setMessage('服务已启动', 'ok');
    render(res.status);
  } else {
    setMessage(res.error || '启动失败', 'err');
    render(res.status);
  }
});

$('btnStop').addEventListener('click', async () => {
  if (busy) return;
  setBusy(true, '正在停止服务…');
  const res = await window.launcher.stop();
  setBusy(false);
  render(res.status);
  setMessage('服务已停止', 'ok');
});

$('openLocal').addEventListener('click', () => {
  if (lastStatus?.localUrl) window.launcher.open(lastStatus.localUrl);
});

$('openLan').addEventListener('click', () => {
  const url = $('lanUrl').dataset.url;
  if (url) window.launcher.open(url);
});

window.launcher.onStatus(render);
window.launcher.probe().then(render);
