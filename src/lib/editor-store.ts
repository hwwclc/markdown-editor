// EXPORTS: IDoc{id,title,content,updatedAt}, setStorageScope, loadDocs, saveDocs, loadActiveId, saveActiveId, loadTheme, saveTheme, createDoc
const BASE_NS = 'mzmd-editor';

// 本机缓存按账户分区：同一台设备登录不同账户时互不可见
let NS = BASE_NS;

/** 切换本机缓存的作用域（传入账户 id）；传空串回到未登录的默认命名空间 */
export function setStorageScope(scope: string) {
  NS = scope ? `${BASE_NS}:${scope}` : BASE_NS;
}

export interface IDoc {
  id: string;
  title: string;
  content: string;
  updatedAt: number;
}

const WELCOME_LINES = [
  '# 欢迎使用墨笺',
  '',
  '左边写，右边看，一屏之内完成 Markdown 写作与排版预览。',
  '',
  '## 快速上手',
  '',
  '- 顶部工具栏可一键插入格式，也支持 `Ctrl+B` 加粗、`Ctrl+I` 斜体、`Ctrl+K` 链接',
  '- 左侧文档库管理多篇草稿，编辑内容自动保存并同步到服务',
  '- 右上角切换仅编辑 / 分屏 / 仅预览，以及深浅色主题、专注模式',
  '- 右侧大纲按标题层级生成，点击即可跳到对应段落',
  '',
  '## 账户与跨设备使用',
  '',
  '每个账户的文档彼此独立，别人登录看不到你的内容。',
  '在同一 Wi-Fi 下的手机或平板上打开 `https://本机IP:27841/`，用同一个账户登录，',
  '只要这台电脑上的墨笺服务在运行，两边看到的就是同一份文档，改完自动同步。',
  '',
  '## 数学公式',
  '',
  '行内公式 $E = mc^2$，独立公式居中排版：',
  '',
  '$$',
  '\\int_0^1 x^2\\,\\mathrm{d}x = \\frac{1}{3}',
  '$$',
  '',
  '## 流程图',
  '',
  '```mermaid',
  'flowchart LR',
  '  A[想法] --> B(草稿)',
  '  B --> C{满意吗}',
  '  C -->|是| D[导出分享]',
  '  C -->|否| B',
  '```',
  '',
  '## 代码块',
  '',
  '```python',
  'def greet(name: str) -> str:',
  '    return f"你好，{name}"',
  '```',
  '',
  '## 表格与任务清单',
  '',
  '| 功能 | 快捷键 | 说明 |',
  '| --- | --- | --- |',
  '| 加粗 | Ctrl+B | 选中文字加粗 |',
  '| 斜体 | Ctrl+I | 选中文字倾斜 |',
  '| 链接 | Ctrl+K | 插入链接地址 |',
  '',
  '- [x] 支持 Markdown 常用语法',
  '- [x] 支持 LaTeX 公式与 Mermaid 图表',
  '- [ ] 写下你的第一篇笔记',
  '',
  '> 写作是把想法变清楚的过程，先写下来，再慢慢修改。',
].join('\n');

export function createDoc(title: string, content = ''): IDoc {
  return {
    id: `doc-${Date.now()}-${Math.round(Math.random() * 1000)}`,
    title: title.trim() || '未命名文档',
    content,
    updatedAt: Date.now(),
  };
}

function welcomeDoc(): IDoc {
  return { id: 'welcome', title: '欢迎使用墨笺', content: WELCOME_LINES, updatedAt: 0 };
}

export function loadDocs(): IDoc[] {
  try {
    const raw = localStorage.getItem(`${NS}:docs`);
    if (!raw) return [welcomeDoc()];
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed) && parsed.length > 0) {
      const list = parsed.filter(
        (item): item is IDoc =>
          typeof item === 'object' && item !== null && typeof (item as IDoc).id === 'string' && typeof (item as IDoc).content === 'string',
      );
      if (list.length > 0) return list;
    }
  } catch {
    /* 隐私模式下静默降级 */
  }
  return [welcomeDoc()];
}

export function saveDocs(docs: IDoc[]) {
  try {
    localStorage.setItem(`${NS}:docs`, JSON.stringify(docs));
  } catch {
    /* ignore */
  }
}

export function loadActiveId(): string {
  try {
    return localStorage.getItem(`${NS}:active`) || 'welcome';
  } catch {
    return 'welcome';
  }
}

export function saveActiveId(id: string) {
  try {
    localStorage.setItem(`${NS}:active`, id);
  } catch {
    /* ignore */
  }
}

export function loadTheme(): 'light' | 'dark' {
  try {
    return localStorage.getItem(`${NS}:theme`) === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

export function saveTheme(theme: 'light' | 'dark') {
  try {
    localStorage.setItem(`${NS}:theme`, theme);
  } catch {
    /* ignore */
  }
}

// 删除墓碑：记录被删文档及删除时间，用于与共享服务端合并，避免已删文档被别的设备写回
export function loadDeleted(): Record<string, number> {
  try {
    const raw = localStorage.getItem(`${NS}:deleted`);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === 'object') return parsed as Record<string, number>;
  } catch {
    /* ignore */
  }
  return {};
}

export function saveDeleted(map: Record<string, number>) {
  try {
    if (Object.keys(map).length === 0) localStorage.removeItem(`${NS}:deleted`);
    else localStorage.setItem(`${NS}:deleted`, JSON.stringify(map));
  } catch {
    /* ignore */
  }
}
