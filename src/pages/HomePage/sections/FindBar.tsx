import { useState, type RefObject } from 'react';
import { toast } from 'sonner';
import { findMatches } from '@/lib/markdown-utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ChevronDown, ChevronUp, Replace, Search, X } from 'lucide-react';

interface IFindBarProps {
  content: string;
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  onChangeContent: (next: string) => void;
  onClose: () => void;
}

export default function FindBar({ content, textareaRef, onChangeContent, onClose }: IFindBarProps) {
  const [query, setQuery] = useState('');
  const [replacement, setReplacement] = useState('');
  const [index, setIndex] = useState(0);

  const matches = findMatches(content, query);
  const safeIndex = matches.length > 0 ? Math.min(index, matches.length - 1) : 0;

  const selectAt = (at: number) => {
    const ta = textareaRef.current;
    if (!ta) return;
    ta.focus();
    ta.setSelectionRange(at, at + query.length);
  };

  const move = (dir: 1 | -1) => {
    if (matches.length === 0) {
      toast.info('没有找到匹配内容');
      return;
    }
    const next = (safeIndex + dir + matches.length) % matches.length;
    setIndex(next);
    selectAt(matches[next]);
  };

  const replaceCurrent = () => {
    if (matches.length === 0) {
      toast.info('没有找到匹配内容');
      return;
    }
    const at = matches[safeIndex];
    const next = content.slice(0, at) + replacement + content.slice(at + query.length);
    onChangeContent(next);
    toast.success('已替换一处');
  };

  const replaceAll = () => {
    if (matches.length === 0) {
      toast.info('没有找到匹配内容');
      return;
    }
    onChangeContent(content.split(query).join(replacement));
    toast.success(`已替换 ${matches.length} 处`);
  };

  return (
    <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border bg-muted/60 px-3 py-2">
      <div className="relative w-48">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={query}
          autoFocus
          placeholder="查找内容"
          onChange={(e) => {
            setQuery(e.target.value);
            setIndex(0);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              move(e.shiftKey ? -1 : 1);
            }
            if (e.key === 'Escape') onClose();
          }}
          className="h-8 pl-8 text-xs"
        />
      </div>
      <span className="min-w-14 text-xs tabular-nums text-muted-foreground">
        {matches.length ? `${safeIndex + 1} / ${matches.length}` : '0 处'}
      </span>
      <Button type="button" size="sm" variant="ghost" className="h-8 w-8 p-0" onClick={() => move(-1)} title="上一处">
        <ChevronUp className="size-4" />
      </Button>
      <Button type="button" size="sm" variant="ghost" className="h-8 w-8 p-0" onClick={() => move(1)} title="下一处">
        <ChevronDown className="size-4" />
      </Button>
      <Input
        value={replacement}
        placeholder="替换为"
        onChange={(e) => setReplacement(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') onClose();
        }}
        className="h-8 w-48 text-xs"
      />
      <Button type="button" size="sm" variant="outline" className="h-8 gap-1.5 text-xs" onClick={replaceCurrent}>
        <Replace className="size-3.5" />
        替换
      </Button>
      <Button type="button" size="sm" variant="outline" className="h-8 text-xs" onClick={replaceAll}>
        全部替换
      </Button>
      <Button type="button" size="sm" variant="ghost" className="h-8 w-8 p-0" onClick={onClose} title="关闭查找">
        <X className="size-4" />
      </Button>
    </div>
  );
}
