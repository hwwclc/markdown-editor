import type { IHeading } from '@/lib/markdown-utils';
import { ListTree } from 'lucide-react';

interface IOutlinePaneProps {
  headings: IHeading[];
  onJump: (id: string) => void;
}

export default function OutlinePane({ headings, onJump }: IOutlinePaneProps) {
  return (
    <aside className="flex h-full w-56 shrink-0 flex-col border-l border-border bg-sidebar">
      <div className="flex h-11 items-center gap-2 border-b border-border px-4 text-xs font-medium tracking-wide text-muted-foreground">
        <ListTree className="size-4" />
        大纲
        <span className="ml-auto tabular-nums">{headings.length}</span>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 py-3">
        {headings.length === 0 ? (
          <p className="px-3 py-6 text-xs leading-relaxed text-muted-foreground">
            用 # 号写标题后，这里会自动生成文档大纲。
          </p>
        ) : (
          headings.map((heading, index) => (
            <button
              key={`${heading.id}-${index}`}
              type="button"
              onClick={() => onJump(heading.id)}
              className="block w-full truncate rounded-md py-1.5 pr-2 text-left text-[13px] text-secondary-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
              style={{ paddingLeft: `${12 + (Math.min(heading.level, 4) - 1) * 12}px` }}
              title={heading.text}
            >
              {heading.text}
            </button>
          ))
        )}
      </div>
    </aside>
  );
}
