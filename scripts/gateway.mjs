// 墨笺入口网关
// 监听 27841，按首字节分流：
//   - 0x16 开头 → TLS 握手，原样转发给内部 HTTPS 服务（127.0.0.1:27840）
//   - 其余      → 当作明文 HTTP，返回 301 跳到 https://同一地址
// 这样手机/平板无论输 http:// 还是 https:// 、带不带协议都能打开。
import net from 'node:net';

const LISTEN_PORT = 27841;
const UPSTREAM_HOST = '127.0.0.1';
const UPSTREAM_PORT = 27840;
const IDLE_MS = 8000;

function buildHost(socket) {
  let addr = socket.localAddress || 'localhost';
  if (addr.startsWith('::ffff:')) addr = addr.slice(7);
  if (addr.includes(':') && !addr.startsWith('[')) addr = `[${addr}]`;
  return `${addr}:${LISTEN_PORT}`;
}

const server = net.createServer((client) => {
  client.setTimeout(IDLE_MS);
  client.on('error', () => client.destroy());
  client.on('timeout', () => client.destroy());

  let handled = false;
  client.once('data', (chunk) => {
    handled = true;

    // TLS ClientHello（历史上第一个字节固定 0x16）
    if (chunk[0] === 0x16) {
      // TLS 长连接（页面、HMR WebSocket）必须取消空闲超时，否则会被中途掐断
      client.setTimeout(0);
      const upstream = net.connect(UPSTREAM_PORT, UPSTREAM_HOST, () => {
        upstream.write(chunk);
        client.pipe(upstream);
        upstream.pipe(client);
      });
      upstream.setTimeout(0);
      upstream.setNoDelay(true);
      client.setNoDelay(true);
      upstream.on('error', () => client.destroy());
      client.on('close', () => upstream.destroy());
      return;
    }

    // 明文 HTTP → 跳到 HTTPS
    const head = chunk.toString('latin1');
    const pathMatch = head.match(/^[A-Z]+ (\S+) HTTP\//);
    const hostMatch = head.match(/\r\nHost:\s*([^\r\n]+)/i);
    const target = `https://${hostMatch ? hostMatch[1].trim() : buildHost(client)}${pathMatch ? pathMatch[1] : '/'}`;

    client.end(
      'HTTP/1.1 301 Moved Permanently\r\n' +
      `Location: ${target}\r\n` +
      'Connection: close\r\n' +
      'Content-Length: 0\r\n' +
      '\r\n',
    );
  });

  client.on('close', () => {
    if (!handled) client.destroy();
  });
});

server.on('error', (err) => {
  console.error('[gateway] error:', err.message);
  process.exit(1);
});

server.listen({ port: LISTEN_PORT, host: '::', ipv6Only: false }, () => {
  console.log(`[gateway] listening on :${LISTEN_PORT} -> https ${UPSTREAM_HOST}:${UPSTREAM_PORT}`);
});
