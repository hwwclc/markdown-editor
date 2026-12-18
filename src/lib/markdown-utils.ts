// EXPORTS: IHeading{level,text,id}, IEditorAction, countWords, extractHeadings, getCursor, applyAction, findMatches, downloadText, buildHtmlDocument
import GithubSlugger from 'github-slugger';

export interface IHeading {
  level: number;
  text: string;
  id: string;
}

export type IEditorAction =
  | 'bold'
  | 'italic'
  | 'strike'
  | 'h1'
  | 'h2'
  | 'h3'
  | 'bullet'
  | 'ordered'
  | 'task'
  | 'quote'
  | 'link'
  | 'image'
  | 'table'
  | 'code'
  | 'math'
  | 'mermaid'
  | 'hr';

interface IEditResult {
  content: string;
  start: number;
  end: number;
}

export function countWords(text: string): number {
  const cjk = text.match(/[\u4e00-\u9fa5]/g)?.length ?? 0;
  const words = text.replace(/[\u4e00-\u9fa5]/g, ' ').match(/[A-Za-z0-9_'’-]+/g)?.length ?? 0;
  return cjk + words;
}

export function getCursor(content: string, index: number): { line: number; col: number } {
  const before = content.slice(0, index);
  const line = before.split('\n').length;
  const col = index - before.lastIndexOf('\n');
  return { line, col };
}

export function extractHeadings(content: string): IHeading[] {
  const slugger = new GithubSlugger();
  const headings: IHeading[] = [];
  let inCode = false;
  content.split('\n').forEach((line) => {
    const trimmed = line.trimStart();
    if (trimmed.startsWith('```') || trimmed.startsWith('~~~')) {
      inCode = !inCode;
      return;
    }
    if (inCode) return;
    const match = /^(#{1,4})\s+(.+?)\s*#*\s*$/.exec(trimmed);
    if (!match) return;
    const text = match[2]
      .replace(/[*_`]/g, '')
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      .replace(/<[^>]+>/g, '')
      .trim();
    if (!text) return;
    headings.push({ level: match[1].length, text, id: slugger.slug(text) });
  });
  return headings;
}

export function findMatches(content: string, query: string): number[] {
  if (!query) return [];
  const result: number[] = [];
  let from = 0;
  while (from <= content.length) {
    const at = content.indexOf(query, from);
    if (at === -1) break;
    result.push(at);
    from = at + query.length;
  }
  return result;
}

export function applyAction(content: string, start: number, end: number, action: IEditorAction): IEditResult {
  const selected = content.slice(start, end);
  const fence = '```';

  const wrapSelection = (before: string, after: string, placeholder: string): IEditResult => {
    const text = selected || placeholder;
    const next = content.slice(0, start) + before + text + after + content.slice(end);
    const s = start + before.length;
    return { content: next, start: s, end: s + text.length };
  };

  const applyLinePrefix = (prefix: string, numbered = false): IEditResult => {
    const lineStart = content.lastIndexOf('\n', start - 1) + 1;
    const nextBreak = content.indexOf('\n', end);
    const blockEnd = nextBreak === -1 ? content.length : nextBreak;
    const block = content.slice(lineStart, blockEnd);
    const text = block
      .split('\n')
      .map((line, i) => (numbered ? `${i + 1}. ${line}` : `${prefix}${line}`))
      .join('\n');
    const next = content.slice(0, lineStart) + text + content.slice(blockEnd);
    return { content: next, start: lineStart, end: lineStart + text.length };
  };

  const applyHeading = (level: number): IEditResult => {
    const marks = `${'#'.repeat(level)} `;
    const lineStart = content.lastIndexOf('\n', start - 1) + 1;
    const nextBreak = content.indexOf('\n', end);
    const blockEnd = nextBreak === -1 ? content.length : nextBreak;
    const text = content
      .slice(lineStart, blockEnd)
      .split('\n')
      .map((line) => `${marks}${line.replace(/^#{1,6}\s+/, '')}`)
      .join('\n');
    const next = content.slice(0, lineStart) + text + content.slice(blockEnd);
    return { content: next, start: lineStart, end: lineStart + text.length };
  };

  const insertBlock = (block: string): IEditResult => {
    const before = start > 0 && content[start - 1] !== '\n' ? '\n\n' : '';
    const after = end < content.length && content[end] !== '\n' ? '\n\n' : '';
    const next = content.slice(0, start) + before + block + after + content.slice(end);
    const s = start + before.length;
    return { content: next, start: s, end: s + block.length };
  };

  switch (action) {
    case 'bold':
      return wrapSelection('**', '**', '加粗文字');
    case 'italic':
      return wrapSelection('*', '*', '斜体文字');
    case 'strike':
      return wrapSelection('~~', '~~', '删除文字');
    case 'h1':
      return applyHeading(1);
    case 'h2':
      return applyHeading(2);
    case 'h3':
      return applyHeading(3);
    case 'bullet':
      return applyLinePrefix('- ');
    case 'ordered':
      return applyLinePrefix('', true);
    case 'task':
      return applyLinePrefix('- [ ] ');
    case 'quote':
      return applyLinePrefix('> ');
    case 'link': {
      const text = selected || '链接文字';
      const tpl = `[${text}](https://)`;
      const next = content.slice(0, start) + tpl + content.slice(end);
      const urlStart = start + text.length + 3;
      return { content: next, start: urlStart, end: urlStart + 8 };
    }
    case 'image': {
      const text = selected || '图片描述';
      const tpl = `![${text}](https://)`;
      const next = content.slice(0, start) + tpl + content.slice(end);
      const urlStart = start + text.length + 4;
      return { content: next, start: urlStart, end: urlStart + 8 };
    }
    case 'table': {
      const table = [
        '| 列一 | 列二 | 列三 |',
        '| --- | --- | --- |',
        '| 内容 | 内容 | 内容 |',
        '| 内容 | 内容 | 内容 |',
      ].join('\n');
      return insertBlock(table);
    }
    case 'code': {
      const body = selected || '代码';
      return insertBlock(`${fence}\n${body}\n${fence}`);
    }
    case 'math': {
      if (!selected || selected.includes('\n')) {
        return insertBlock(['$$', selected || 'E = mc^2', '$$'].join('\n'));
      }
      return wrapSelection('$', '$', 'x^2');
    }
    case 'mermaid': {
      return insertBlock([`${fence}mermaid`, 'flowchart LR', '  A[开始] --> B[结束]', fence].join('\n'));
    }
    case 'hr':
      return insertBlock('---');
    default:
      return { content, start, end };
  }
}

export function downloadText(filename: string, text: string, mime: string) {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

const EXPORT_CSS = `
body{margin:0;background:#faf8f4;color:#22292d;font-family:"Noto Serif SC","Songti SC",Georgia,serif;line-height:1.85}
.markdown-body{max-width:760px;margin:0 auto;padding:56px 24px 96px;font-size:16px}
h1,h2,h3,h4{font-weight:600;line-height:1.35;margin:1.9em 0 .7em}
h1{font-size:1.9rem;padding-bottom:.45rem;border-bottom:1px solid #e2ddd3}
h2{font-size:1.45rem}h3{font-size:1.2rem}h4{font-size:1.05rem}
p,li{margin:.7em 0}ul,ol{padding-left:1.4em}li{margin:.3em 0}
a{color:#23506b;text-underline-offset:3px}
blockquote{margin:1em 0;padding:.6em 1em;border-left:3px solid #d8cfbf;background:#f3efe8}
code{font-family:"JetBrains Mono",Consolas,monospace;font-size:.88em;background:#f0ece4;padding:.15em .4em;border-radius:4px}
pre{background:#f3efe8;border:1px solid #e2ddd3;border-radius:8px;padding:1em 1.15em;overflow-x:auto}
pre code{background:transparent;padding:0}
table{width:100%;border-collapse:collapse;margin:1.1em 0;font-size:.92rem}
th,td{border:1px solid #e2ddd3;padding:.5em .75em;text-align:left}
th{background:#f3efe8}
img{max-width:100%}
hr{border:0;border-top:1px solid #e2ddd3;margin:2em 0}
.katex-display{overflow-x:auto;padding:.3em 0}
input[type=checkbox]{margin-right:.4em}
`;

export function buildHtmlDocument(title: string, bodyHtml: string): string {
  const safeTitle = title.replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return [
    '<!doctype html>',
    '<html lang="zh-CN">',
    '<head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>${safeTitle}</title>`,
    '<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.16.9/dist/katex.min.css">',
    `<style>${EXPORT_CSS}</style>`,
    '</head>',
    '<body>',
    '<article class="markdown-body">',
    bodyHtml,
    '</article>',
    '</body>',
    '</html>',
  ].join('\n');
}
