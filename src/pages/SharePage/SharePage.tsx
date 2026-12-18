import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import ReactMarkdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import rehypeHighlight from 'rehype-highlight';
import rehypeSlug from 'rehype-slug';
import MermaidDiagram from '@/components/MermaidDiagram';
import { fetchPublicShare, type IPublicShare } from '@/lib/share-store';

type ShareState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ok'; data: IPublicShare };

export default function SharePage() {
  const { token } = useParams<{ token: string }>();
  const [state, setState] = useState<ShareState>({ status: 'loading' });

  useEffect(() => {
    if (!token) return;
    let alive = true;
    void (async () => {
      const res = await fetchPublicShare(token);
      if (!alive) return;
      if (res.ok && res.data) setState({ status: 'ok', data: res.data });
      else setState({ status: 'error', message: res.error ?? '链接不可用' });
    })();
    return () => {
      alive = false;
    };
  }, [token]);

  // 标签页标题：打开分享文档时显示文档名，离开后还原默认标题
  useEffect(() => {
    const defaultTitle = '墨笺 · Markdown 编辑器';
    document.title = state.status === 'ok' && state.data.title ? `${state.data.title} · 墨笺` : defaultTitle;
    return () => {
      document.title = defaultTitle;
    };
  }, [state]);

  const components: Components = {
    code({ className, children }) {
      const lang = /language-([a-z0-9-]+)/i.exec(className ?? '')?.[1];
      if (lang === 'mermaid') {
        return <MermaidDiagram code={String(children).replace(/\n$/, '')} isDark={false} />;
      }
      return <code className={className}>{children}</code>;
    },
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b border-border">
        <div className="mx-auto flex max-w-3xl items-center gap-2 px-6 py-4">
          <div className="flex size-8 items-center justify-center rounded-md bg-primary font-serif text-base font-semibold text-primary-foreground">
            墨
          </div>
          <p className="text-sm text-muted-foreground">分享的文档（只读）</p>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-6 py-8">
        {!token ? (
          <div className="py-16 text-center">
            <p className="text-base font-medium text-destructive">分享链接缺少标识</p>
          </div>
        ) : state.status === 'loading' ? (
          <p className="py-16 text-center text-sm text-muted-foreground">正在打开分享…</p>
        ) : state.status === 'error' ? (
          <div className="py-16 text-center">
            <p className="text-base font-medium text-destructive">无法查看该文档</p>
            <p className="mt-2 text-sm text-muted-foreground">{state.message}</p>
          </div>
        ) : (
          <article>
            <h1 className="mb-6 font-serif text-2xl font-semibold">{state.data.title}</h1>
            <div className="md-preview">
              <ReactMarkdown
                remarkPlugins={[remarkGfm, remarkMath]}
                rehypePlugins={[rehypeSlug, rehypeKatex, [rehypeHighlight, { detect: false, ignoreMissing: true }]]}
                components={components}
              >
                {state.data.content}
              </ReactMarkdown>
            </div>
            <footer className="mt-12 border-t border-border pt-4 text-center text-xs text-muted-foreground">
              本文档由墨笺 Markdown 编辑器分享，内容以原作者发布为准
            </footer>
          </article>
        )}
      </main>
    </div>
  );
}
