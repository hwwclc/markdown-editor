// 生成墨笺局域网 HTTPS 自签证书（含本机所有局域网 IP 的 SAN）
// 用法：node scripts/gen-cert.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import selfsigned from 'selfsigned';

const outDir = path.resolve(import.meta.dirname, '..', 'certs');
fs.mkdirSync(outDir, { recursive: true });

const ips = new Set(['127.0.0.1']);
for (const list of Object.values(os.networkInterfaces())) {
  for (const item of list ?? []) {
    if (item.family === 'IPv4' && !item.internal && !item.address.startsWith('169.254.')) {
      ips.add(item.address);
    }
  }
}

// --check：仅判断现有证书是否仍覆盖当前网络；0=匹配，1=需要重签，2=缺失
if (process.argv.includes('--check')) {
  const metaFile = path.join(outDir, 'meta.json');
  const crtFile = path.join(outDir, 'mojian-cert.pem');
  if (!fs.existsSync(metaFile) || !fs.existsSync(crtFile)) {
    console.log('missing');
    process.exit(2);
  }
  const meta = JSON.parse(fs.readFileSync(metaFile, 'utf-8'));
  const same =
    JSON.stringify([...(meta.ips ?? [])].sort()) === JSON.stringify([...ips].sort());
  console.log(same ? 'ok' : 'stale');
  process.exit(same ? 0 : 1);
}

const altNames = [
  { type: 2, value: 'localhost' },
  ...[...ips].map((ip) => ({ type: 7, ip })),
];

const attrs = [{ name: 'commonName', value: 'localhost' }];
const pems = await Promise.resolve(
  selfsigned.generate(attrs, {
    days: 3650,
    keySize: 2048,
    algorithm: 'sha256',
    extensions: [
      { name: 'basicConstraints', cA: true },
      { name: 'keyUsage', keyCertSign: true, digitalSignature: true, keyEncipherment: true },
      { name: 'extKeyUsage', serverAuth: true },
      { name: 'subjectAltName', altNames },
    ],
  }),
);

fs.writeFileSync(path.join(outDir, 'mojian-key.pem'), pems.private, 'utf-8');
fs.writeFileSync(path.join(outDir, 'mojian-cert.pem'), pems.cert, 'utf-8');
// 供设备端安装信任的同名证书
fs.writeFileSync(path.join(outDir, 'mojian-ca.crt'), pems.cert, 'utf-8');

// 记录覆盖的 IP 与指纹，启动脚本据此判断是否需要重签
const x509 = new crypto.X509Certificate(pems.cert);
const meta = {
  ips: [...ips].sort(),
  thumbprint: x509.fingerprint.replace(/:/g, ''),
  generatedAt: new Date().toISOString(),
  notAfter: x509.validTo,
};
fs.writeFileSync(path.join(outDir, 'meta.json'), JSON.stringify(meta, null, 2), 'utf-8');

console.log('证书已生成：', outDir);
console.log('覆盖域名/IP：localhost,', [...ips].join(', '));
console.log('指纹(SHA1)：', meta.thumbprint);
console.log('设备端安装信任的文件：certs\\mojian-ca.crt');
