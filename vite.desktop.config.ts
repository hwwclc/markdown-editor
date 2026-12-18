import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// 桌面版（Electron）专用构建：产物直出 dist/desktop-app，用相对路径引资源，
// 不套用妙搭托管的分层输出插件（桌面应用直接从本地文件加载）
export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
  define: {
    'import.meta.env.MIAODA_CLIENT_BASE_PATH': JSON.stringify('/'),
  },
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, 'src'),
    },
  },
  build: {
    outDir: 'dist/desktop-app',
    emptyOutDir: true,
  },
});
