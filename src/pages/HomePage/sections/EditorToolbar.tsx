import type { IEditorAction } from '@/lib/markdown-utils';
import { Button } from '@/components/ui/button';
import {
  Bold,
  Code,
  GitBranch,
  Heading1,
  Heading2,
  Heading3,
  Image,
  Italic,
  Link,
  List,
  ListChecks,
  ListOrdered,
  Minus,
  Quote,
  Sigma,
  Strikethrough,
  Table,
  type LucideIcon,
} from 'lucide-react';

interface IEditorToolbarProps {
  onAction: (action: IEditorAction) => void;
}

interface IToolItem {
  action: IEditorAction;
  label: string;
  icon: LucideIcon;
}

const GROUPS: IToolItem[][] = [
  [
    { action: 'bold', label: '加粗 Ctrl+B', icon: Bold },
    { action: 'italic', label: '斜体 Ctrl+I', icon: Italic },
    { action: 'strike', label: '删除线', icon: Strikethrough },
  ],
  [
    { action: 'h1', label: '一级标题', icon: Heading1 },
    { action: 'h2', label: '二级标题', icon: Heading2 },
    { action: 'h3', label: '三级标题', icon: Heading3 },
  ],
  [
    { action: 'bullet', label: '无序列表', icon: List },
    { action: 'ordered', label: '有序列表', icon: ListOrdered },
    { action: 'task', label: '任务清单', icon: ListChecks },
    { action: 'quote', label: '引用', icon: Quote },
  ],
  [
    { action: 'link', label: '链接 Ctrl+K', icon: Link },
    { action: 'image', label: '插入图片', icon: Image },
    { action: 'table', label: '插入表格', icon: Table },
  ],
  [
    { action: 'code', label: '代码块', icon: Code },
    { action: 'math', label: '数学公式', icon: Sigma },
    { action: 'mermaid', label: '流程图', icon: GitBranch },
    { action: 'hr', label: '分隔线', icon: Minus },
  ],
];

export default function EditorToolbar({ onAction }: IEditorToolbarProps) {
  return (
    <div className="flex h-11 shrink-0 items-center gap-1 overflow-x-auto border-b border-border bg-background px-3">
      {GROUPS.map((group, groupIndex) => (
        <div key={groupIndex} className="flex items-center">
          {group.map((item) => (
            <Button
              key={item.action}
              type="button"
              variant="ghost"
              size="sm"
              title={item.label}
              onClick={() => onAction(item.action)}
              className="h-8 w-8 shrink-0 p-0 text-muted-foreground hover:bg-accent hover:text-accent-foreground"
            >
              <item.icon className="size-4" />
            </Button>
          ))}
          {groupIndex < GROUPS.length - 1 && <span className="mx-1.5 h-5 w-px shrink-0 bg-border" />}
        </div>
      ))}
      <span className="ml-auto hidden shrink-0 pl-3 text-xs text-muted-foreground sm:block">
        选中文字后点按钮，格式会套在选区上
      </span>
    </div>
  );
}
