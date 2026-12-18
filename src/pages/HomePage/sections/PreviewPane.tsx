import type { RefObject } from 'react';
import ReactMarkdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import rehypeHighlight from 'rehype-highlight';
import rehypeSlug from 'rehype-slug';
import MermaidDiagram from '@/components/MermaidDiagram';

interface IPreviewPaneProps {
  content: string;
  isDark: boolean;
  scrollRef: RefObject<HTMLDivElement | null>;
  contentRef: RefObject<HTMLDivElement | null>;
}

export default function PreviewPane({ content, isDark, scrollRef, contentRef }: IPreviewPaneProps) {
  const components: Components = {
    code({ className, children }) {
      const lang = /language-([a-z0-9-]+)/i.exec(className ?? '')?.[1];
      if (lang === 'mermaid') {
        return <MermaidDiagram code={String(children).replace(/\n$/, '')} isDark={isDark} />;
      }
      return <code className={className}>{children}</code>;
    },
  };

  return (
    <div ref={scrollRef} className="h-full overflow-y-auto">
      {content.trim() ? (
        <article ref={contentRef} className="md-preview mx-auto max-w-3xl px-8 py-10">
          <ReactMarkdown
            remarkPlugins={[remarkGfm, remarkMath]}
            rehypePlugins={[rehypeSlug, rehypeKatex, [rehypeHighlight, { detect: false, ignoreMissing: true }]]}
            components={components}
          >
            {content}
          </ReactMarkdown>
        </article>
      ) : (
        <div className="flex h-full items-center justify-center px-8 text-sm text-muted-foreground">
          还在等你的第一行文字
        </div>
      )}
    </div>
  );
}
