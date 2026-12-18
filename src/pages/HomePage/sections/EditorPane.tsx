import type { RefObject } from 'react';
import { cn } from '@/lib/utils';

interface IEditorPaneProps {
  content: string;
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  onChange: (next: string) => void;
  onScroll: () => void;
  onCursorChange: (index: number) => void;
  onAction: (action: 'bold' | 'italic' | 'link') => void;
  onFind: () => void;
  onSave: () => void;
  centered: boolean;
}

export default function EditorPane({
  content,
  textareaRef,
  onChange,
  onScroll,
  onCursorChange,
  onAction,
  onFind,
  onSave,
  centered,
}: IEditorPaneProps) {
  return (
    <div className={cn('flex h-full min-w-0 flex-col bg-background', centered && 'items-center')}>
      <div className={cn('flex h-full min-w-0 flex-col', centered && 'w-full max-w-3xl border-x border-border')}>
        <textarea
          ref={textareaRef}
          value={content}
          spellCheck={false}
          placeholder="从一个标题开始…"
          onChange={(e) => onChange(e.target.value)}
          onScroll={onScroll}
          onSelect={(e) => onCursorChange(e.currentTarget.selectionStart)}
          onClick={(e) => onCursorChange(e.currentTarget.selectionStart)}
          onKeyDown={(e) => {
            const meta = e.ctrlKey || e.metaKey;
            if (meta && !e.altKey) {
              const key = e.key.toLowerCase();
              if (key === 'b') {
                e.preventDefault();
                onAction('bold');
              } else if (key === 'i') {
                e.preventDefault();
                onAction('italic');
              } else if (key === 'k') {
                e.preventDefault();
                onAction('link');
              } else if (key === 'f') {
                e.preventDefault();
                onFind();
              } else if (key === 's') {
                e.preventDefault();
                onSave();
              }
            }
            if (e.key === 'Tab') {
              e.preventDefault();
              const el = e.currentTarget;
              const start = el.selectionStart;
              const end = el.selectionEnd;
              onChange(content.slice(0, start) + '  ' + content.slice(end));
              requestAnimationFrame(() => {
                el.setSelectionRange(start + 2, start + 2);
                onCursorChange(start + 2);
              });
            }
          }}
          className="h-full w-full resize-none bg-transparent px-6 py-6 font-mono text-[15px] leading-[1.85] text-foreground outline-none placeholder:text-muted-foreground/70"
        />
      </div>
    </div>
  );
}
