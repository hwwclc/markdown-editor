import { useState } from 'react';
import { format } from 'date-fns';
import type { IDoc } from '@/lib/editor-store';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Check, FileText, Pencil, Plus, Share2, Trash2, Upload, X } from 'lucide-react';

interface IDocSidebarProps {
  docs: IDoc[];
  activeId: string;
  onSelect: (id: string) => void;
  onCreate: () => void;
  onImport: () => void;
  onRename: (id: string, title: string) => void;
  onDelete: (id: string) => void;
  onShare: (doc: IDoc) => void;
  syncMode: 'checking' | 'shared' | 'local';
}

export default function DocSidebar({ docs, activeId, onSelect, onCreate, onImport, onRename, onDelete, onShare, syncMode }: IDocSidebarProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [pendingDelete, setPendingDelete] = useState<IDoc | null>(null);

  const beginRename = (doc: IDoc) => {
    setEditingId(doc.id);
    setDraft(doc.title);
  };

  const commitRename = () => {
    if (editingId) {
      onRename(editingId, draft.trim() || '未命名文档');
      setEditingId(null);
    }
  };

  return (
    <aside className="flex h-full w-64 shrink-0 flex-col border-r border-border bg-sidebar">
      <div className="flex items-center justify-between px-4 pb-2 pt-4">
        <div>
          <p className="text-[13px] font-medium">文档库</p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">{docs.length} 篇草稿</p>
        </div>
      </div>

      <div className="flex gap-2 px-3 pb-3">
        <Button type="button" size="sm" className="h-8 flex-1 gap-1.5 text-xs" onClick={onCreate}>
          <Plus className="size-3.5" />
          新建
        </Button>
        <Button type="button" size="sm" variant="outline" className="h-8 flex-1 gap-1.5 text-xs" onClick={onImport}>
          <Upload className="size-3.5" />
          导入
        </Button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-4">
        {docs.map((doc) => {
          const active = doc.id === activeId;
          if (editingId === doc.id) {
            return (
              <div key={doc.id} className="mb-1 flex items-center gap-1 rounded-md bg-accent px-2 py-1.5">
                <Input
                  value={draft}
                  autoFocus
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') commitRename();
                    if (e.key === 'Escape') setEditingId(null);
                  }}
                  className="h-7 text-xs"
                />
                <Button type="button" size="sm" variant="ghost" className="h-7 w-7 p-0" onClick={commitRename} title="保存标题">
                  <Check className="size-3.5" />
                </Button>
                <Button type="button" size="sm" variant="ghost" className="h-7 w-7 p-0" onClick={() => setEditingId(null)} title="取消">
                  <X className="size-3.5" />
                </Button>
              </div>
            );
          }
          return (
            <div
              key={doc.id}
              role="button"
              tabIndex={0}
              onClick={() => onSelect(doc.id)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') onSelect(doc.id);
              }}
              className={cn(
                'group mb-1 flex cursor-pointer items-start gap-2 rounded-md px-2 py-2 transition-colors',
                active ? 'bg-accent text-accent-foreground' : 'hover:bg-accent/60',
              )}
            >
              <FileText className={cn('mt-0.5 size-4 shrink-0', active ? 'text-primary' : 'text-muted-foreground')} />
              <div className="min-w-0 flex-1">
                <p className={cn('truncate text-[13px]', active ? 'font-medium' : 'text-secondary-foreground')}>{doc.title}</p>
                <p className="mt-0.5 text-[11px] tabular-nums text-muted-foreground">
                  {doc.updatedAt ? format(new Date(doc.updatedAt), 'MM-dd HH:mm') : '示例文档'}
                </p>
              </div>
              <div className="flex shrink-0 items-center opacity-0 transition-opacity group-hover:opacity-100">
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-6 w-6 p-0 text-muted-foreground"
                  title="分享"
                  onClick={(e) => {
                    e.stopPropagation();
                    onShare(doc);
                  }}
                >
                  <Share2 className="size-3" />
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-6 w-6 p-0 text-muted-foreground"
                  title="重命名"
                  onClick={(e) => {
                    e.stopPropagation();
                    beginRename(doc);
                  }}
                >
                  <Pencil className="size-3" />
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-6 w-6 p-0 text-muted-foreground hover:text-destructive"
                  title="删除"
                  onClick={(e) => {
                    e.stopPropagation();
                    setPendingDelete(doc);
                  }}
                >
                  <Trash2 className="size-3" />
                </Button>
              </div>
            </div>
          );
        })}
      </div>

      <div className="border-t border-sidebar-border px-4 py-3 text-[11px] leading-relaxed text-muted-foreground">
        {syncMode === 'shared'
          ? '文档保存在这台电脑的服务上，只属于当前登录的账户；其他设备登录同一账户即可看到。重要文稿仍建议导出 Markdown 备份。'
          : syncMode === 'checking'
            ? '正在连接服务…'
            : '内容保存在当前设备本地，换设备不共享。重要文稿请导出 Markdown 备份。'}
      </div>

      <AlertDialog
        open={pendingDelete !== null}
        onOpenChange={(open) => {
          if (!open) setPendingDelete(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>删除这篇文档？</AlertDialogTitle>
            <AlertDialogDescription>
              「{pendingDelete?.title}」将从文档库中移除，删除后无法恢复
              {syncMode === 'shared' ? '，其他连接同一服务的设备也会同步删除' : ''}。需要保留的话先导出 Markdown。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (pendingDelete) onDelete(pendingDelete.id);
                setPendingDelete(null);
              }}
            >
              删除
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </aside>
  );
}
