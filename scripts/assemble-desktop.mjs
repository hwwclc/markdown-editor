import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outputDir = path.join(root, 'dist', 'output');
const resourceDir = path.join(root, 'dist', 'output_resource', 'assets');
const appDir = path.join(root, 'dist', 'desktop-app');

if (!fs.existsSync(outputDir)) {
  console.error('未找到 dist/output，请先执行 vite build');
  process.exit(1);
}

fs.rmSync(appDir, { recursive: true, force: true });
fs.cpSync(outputDir, appDir, { recursive: true });

if (fs.existsSync(resourceDir)) {
  fs.cpSync(resourceDir, path.join(appDir, 'assets'), { recursive: true });
}

fs.rmSync(path.join(appDir, 'routes.json'), { force: true });

console.log(`桌面版静态资源已生成：${appDir}`);
