import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import {
  CircleHelp,
  Columns,
  Download,
  Eye,
  Maximize2,
  Minimize2,
  Moon,
  PanelLeft,
  PanelRight,
  Pencil,
  Search,
  Sun,
} from 'lucide-react';
import { Toaster } from '@/components/ui/sonner';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import {
  createDoc,
  loadActiveId,
  loadDeleted,
  loadDocs,
  loadTheme,
  saveActiveId,
  saveDeleted,
  saveDocs,
  saveTheme,
  setStorageScope,
  type IDoc,
} from '@/lib/editor-store';
import { docsEqual, fetchSnapshot, getLastSyncError, syncWithServer, type IQuota } from '@/lib/sync-store';
import { useAuth } from '@/lib/auth-context';
import type { IAuthUser } from '@/lib/auth-store';
import { AuthLoadingScreen, AuthScreen } from '@/components/AuthScreen';
import { UserMenu } from '@/components/UserMenu';
import { AdminPanel } from '@/components/AdminPanel';
import { ShareDialog } from '@/components/ShareDialog';
import {
  applyAction,
  buildHtmlDocument,
  countWords,
  downloadText,
  extractHeadings,
  getCursor,
  type IEditorAction,
} from '@/lib/markdown-utils';
import DocSidebar from './sections/DocSidebar';
import EditorToolbar from './sections/EditorToolbar';
import EditorPane from './sections/EditorPane';
import PreviewPane from './sections/PreviewPane';
import OutlinePane from './sections/OutlinePane';
import FindBar from './sections/FindBar';
import StatusBar from './sections/StatusBar';

type ViewMode = 'edit' | 'split' | 'preview';

const VIEW_OPTIONS: { mode: ViewMode; label: string; icon: typeof Pencil }[] = [
  { mode: 'edit', label: '编辑', icon: Pencil },
  { mode: 'split', label: '分屏', icon: Columns },
  { mode: 'preview', label: '预览', icon: Eye },
];

/** 桌面版服务没开时的本机模式：没有账户，文档只存在这台电脑 */
const LOCAL_USER: IAuthUser = {
  id: 'local',
  username: '本机模式',
  role: 'user',
  createdAt: 0,
  lastLoginAt: null,
};

function safeFileName(title: string): string {
  return (title.trim() || '未命名文档').replace(/[\\/:*?"<>|]/g, '-');
}

/** 未登录时显示登录/注册页；登录后按账户 id 重新挂载工作区，切换账户时状态自然清空 */
export default function HomePage() {
  const { user, loading, offline } = useAuth();
  if (loading) return <AuthLoadingScreen />;
  if (!user && !offline) return <AuthScreen />;
  return <EditorWorkspace key={user?.id ?? 'local'} user={user ?? LOCAL_USER} />;
}

function EditorWorkspace({ user }: { user: IAuthUser }) {
  // 本机缓存按账户分区：必须在任何 load*/save* 之前切好作用域
  setStorageScope(user.id);

  const [docs, setDocs] = useState<IDoc[]>(() => loadDocs());
  const [activeId, setActiveId] = useState<string>(() => loadActiveId());
  const [viewMode, setViewMode] = useState<ViewMode>('split');
  const [theme, setTheme] = useState<'light' | 'dark'>(() => loadTheme());
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [outlineOpen, setOutlineOpen] = useState(true);
  const [focusMode, setFocusMode] = useState(false);
  const [findOpen, setFindOpen] = useState(false);
  const [splitRatio, setSplitRatio] = useState(50);
  const [cursor, setCursor] = useState({ line: 1, col: 1 });
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [syncMode, setSyncMode] = useState<'checking' | 'shared' | 'local'>('checking');
  const [syncPhase, setSyncPhase] = useState<'idle' | 'saving' | 'error'>('idle');
  const [syncedAt, setSyncedAt] = useState<number | null>(null);
  const [quota, setQuota] = useState<IQuota | null>(null);
  const [adminOpen, setAdminOpen] = useState(false);
  const [shareDoc, setShareDoc] = useState<IDoc | null>(null);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const previewScrollRef = useRef<HTMLDivElement>(null);
  const previewContentRef = useRef<HTMLDivElement>(null);
  const splitRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // 同步相关：refs 存放实时值，避免异步回调拿到过期闭包
  const docsRef = useRef<IDoc[]>(docs);
  const activeIdRef = useRef(activeId);
  const deletedRef = useRef<Record<string, number>>(loadDeleted());
  const revRef = useRef(0);
  const busyRef = useRef(false);
  const pendingRef = useRef(false);
  const lastInputRef = useRef(0);

  useEffect(() => {
    docsRef.current = docs;
  }, [docs]);

  useEffect(() => {
    activeIdRef.current = activeId;
  }, [activeId]);

  const pushDocs = useCallback(async (initial: IDoc[]) => {
    let list = initial;

    for (;;) {
      if (busyRef.current) {
        pendingRef.current = true;
        return;
      }
      busyRef.current = true;
      setSyncPhase('saving');
      const snapshot = await syncWithServer(list, deletedRef.current);
      busyRef.current = false;

      if (!snapshot) {
        const message = getLastSyncError();
        if (message) toast.error(message);
        setSyncMode('local');
        setSyncPhase('error');
        return;
      }

      if (snapshot.quota) setQuota(snapshot.quota);
      revRef.current = snapshot.rev;
      // 服务端已接收墓碑，本地可以清空
      if (Object.keys(deletedRef.current).length > 0) {
        deletedRef.current = {};
        saveDeleted({});
      }
      setSyncPhase('idle');
      setSyncedAt(Date.now());
      setSyncMode('shared');

      if (pendingRef.current) {
        pendingRef.current = false;
        list = docsRef.current;
        continue;
      }

      // 仅当本地没有新输入时采纳服务端合并结果（可能是别的设备写的）
      if (docsRef.current === list && !docsEqual(snapshot.docs, list)) {
        setDocs(snapshot.docs);
        if (!snapshot.docs.some((doc) => doc.id === activeIdRef.current) && snapshot.docs[0]) {
          setActiveId(snapshot.docs[0].id);
        }
      }
      return;
    }
  }, []);

  // 首次加载：探测共享服务，连通则双向合并
  useEffect(() => {
    let alive = true;
    void (async () => {
      const snapshot = await fetchSnapshot();
      if (!alive) return;
      if (!snapshot) {
        setSyncMode('local');
        return;
      }
      revRef.current = snapshot.rev;
      if (snapshot.quota) setQuota(snapshot.quota);
      const merged = await syncWithServer(docsRef.current, deletedRef.current);
      if (!alive) return;
      if (!merged) {
        setSyncMode('local');
        return;
      }
      revRef.current = merged.rev;
      if (merged.quota) setQuota(merged.quota);
      if (Object.keys(deletedRef.current).length > 0) {
        deletedRef.current = {};
        saveDeleted({});
      }
      setSyncMode('shared');
      setSyncedAt(Date.now());
      if (merged.docs.length > 0 && !docsEqual(merged.docs, docsRef.current)) {
        setDocs(merged.docs);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  // 轮询：别的设备改动后自动拉取
  useEffect(() => {
    if (syncMode !== 'shared') return;
    const timer = setInterval(() => {
      if (busyRef.current || pendingRef.current) return;
      void (async () => {
        const snapshot = await fetchSnapshot();
        if (!snapshot) {
          setSyncPhase('error');
          return;
        }
        if (snapshot.rev === revRef.current) return;
        const idle = Date.now() - lastInputRef.current > 2500;
        const merged = await syncWithServer(docsRef.current, deletedRef.current);
        if (!merged) {
          setSyncPhase('error');
          return;
        }
        revRef.current = merged.rev;
        if (merged.quota) setQuota(merged.quota);
        setSyncedAt(Date.now());
        setSyncPhase('idle');
        if (idle && !docsEqual(merged.docs, docsRef.current)) {
          setDocs(merged.docs);
          if (!merged.docs.some((doc) => doc.id === activeIdRef.current) && merged.docs[0]) {
            setActiveId(merged.docs[0].id);
          }
        }
      })();
    }, 8000);
    return () => clearInterval(timer);
  }, [syncMode]);

  const activeDoc = docs.find((doc) => doc.id === activeId) ?? docs[0];
  const headings = extractHeadings(activeDoc.content);

  // 标签页标题：当前文档名优先，离开后还原默认标题
  useEffect(() => {
    const defaultTitle = '墨笺 · Markdown 编辑器';
    document.title = activeDoc?.title ? `${activeDoc.title} · 墨笺` : defaultTitle;
    return () => {
      document.title = defaultTitle;
    };
  }, [activeDoc?.title]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    saveTheme(theme);
  }, [theme]);

  useEffect(() => {
    const timer = setTimeout(() => {
      saveDocs(docs);
      setSavedAt(Date.now());
      if (syncMode === 'shared') void pushDocs(docs);
    }, 600);
    return () => clearTimeout(timer);
  }, [docs, syncMode, pushDocs]);

  useEffect(() => {
    saveActiveId(activeId);
  }, [activeId]);

  const updateContent = (next: string) => {
    lastInputRef.current = Date.now();
    setDocs((prev) =>
      prev.map((doc) => (doc.id === activeDoc.id ? { ...doc, content: next, updatedAt: Date.now() } : doc)),
    );
  };

  const handleAction = (action: IEditorAction) => {
    const ta = textareaRef.current;
    if (!ta) {
      updateContent(applyAction(activeDoc.content, activeDoc.content.length, activeDoc.content.length, action).content);
      return;
    }
    const start = ta.selectionStart;
    const end = ta.selectionEnd;
    const result = applyAction(activeDoc.content, start, end, action);
    updateContent(result.content);
    requestAnimationFrame(() => {
      ta.focus();
      ta.setSelectionRange(result.start, result.end);
      setCursor(getCursor(result.content, result.start));
    });
  };

  const handleEditorScroll = () => {
    const ta = textareaRef.current;
    const pv = previewScrollRef.current;
    if (!ta || !pv) return;
    const range = ta.scrollHeight - ta.clientHeight;
    if (range <= 0) return;
    const ratio = ta.scrollTop / range;
    pv.scrollTop = ratio * (pv.scrollHeight - pv.clientHeight);
  };

  const startDrag = () => {
    const move = (ev: MouseEvent) => {
      const rect = splitRef.current?.getBoundingClientRect();
      if (!rect) return;
      const ratio = ((ev.clientX - rect.left) / rect.width) * 100;
      setSplitRatio(Math.min(74, Math.max(26, ratio)));
    };
    const stop = () => {
      document.body.style.cursor = '';
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', stop);
    };
    document.body.style.cursor = 'col-resize';
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', stop);
  };

  const jumpToHeading = (id: string) => {
    const container = previewScrollRef.current;
    if (!container) return;
    const target = container.querySelector(`#${CSS.escape(id)}`);
    target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleCreate = () => {
    const doc = createDoc(`未命名文档 ${docs.length + 1}`);
    setDocs((prev) => [doc, ...prev]);
    setActiveId(doc.id);
    toast.success('已新建一篇文档');
  };

  const handleRename = (id: string, title: string) => {
    setDocs((prev) =>
      prev.map((doc) => (doc.id === id ? { ...doc, title, updatedAt: Date.now() } : doc)),
    );
    toast.success('标题已更新');
  };

  const handleDelete = (id: string) => {
    deletedRef.current[id] = Date.now();
    saveDeleted(deletedRef.current);

    const next = docs.filter((doc) => doc.id !== id);
    if (next.length === 0) {
      const fresh = createDoc('未命名文档');
      setDocs([fresh]);
      setActiveId(fresh.id);
      toast.info('文档已删除，已新建一篇空白文档');
      return;
    }
    setDocs(next);
    if (id === activeId) setActiveId(next[0].id);
    toast.success('文档已删除');
  };

  const handleImportClick = () => fileInputRef.current?.click();

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const doc = createDoc(file.name.replace(/\.(md|markdown|txt)$/i, ''), text);
      setDocs((prev) => [doc, ...prev]);
      setActiveId(doc.id);
      toast.success(`已导入 ${file.name}`);
    } catch {
      toast.error('文件读取失败，请换一个文件再试');
    } finally {
      event.target.value = '';
    }
  };

  const handleExportMd = () => {
    downloadText(`${safeFileName(activeDoc.title)}.md`, activeDoc.content, 'text/markdown;charset=utf-8');
    toast.success('已导出 Markdown');
  };

  const handleExportHtml = () => {
    const body = previewContentRef.current?.innerHTML ?? '';
    if (!body.trim()) {
      toast.info('文档还是空的，先写点内容再导出');
      return;
    }
    downloadText(`${safeFileName(activeDoc.title)}.html`, buildHtmlDocument(activeDoc.title, body), 'text/html;charset=utf-8');
    toast.success('已导出 HTML');
  };

  const viewLabel = viewMode === 'split' ? '分屏视图' : viewMode === 'edit' ? '仅编辑' : '仅预览';
  const showSidebar = sidebarOpen && !focusMode;
  const showOutline = outlineOpen && !focusMode && viewMode !== 'edit';

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-background text-foreground">
      <header className="flex h-14 shrink-0 items-center gap-3 border-b border-border bg-background px-4">
        <div className="flex items-center gap-2.5">
          <div className="flex size-8 items-center justify-center rounded-md bg-primary font-serif text-base font-semibold text-primary-foreground">
            墨
          </div>
          <div className="hidden leading-tight sm:block">
            <p className="font-serif text-[15px] font-semibold tracking-wide">墨笺</p>
            <p className="text-[9px] uppercase tracking-[0.18em] text-muted-foreground">Markdown Studio</p>
          </div>
        </div>
        <div className="h-6 w-px bg-border" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-medium">{activeDoc.title}</p>
          <p className="truncate text-[10px] text-muted-foreground">
            {countWords(activeDoc.content)} 字 ·{' '}
            {syncMode === 'shared' ? '账户文档已同步' : syncMode === 'checking' ? '检测同步中…' : '自动保存在本机'}
          </p>
        </div>

        <ToggleGroup
          type="single"
          value={viewMode}
          onValueChange={(value) => {
            if (value) setViewMode(value as ViewMode);
          }}
          className="shrink-0"
        >
          {VIEW_OPTIONS.map((option) => (
            <ToggleGroupItem key={option.mode} value={option.mode} aria-label={option.label} title={option.label}>
              <option.icon className="size-3.5" />
              <span className="ml-1 hidden text-xs md:inline">{option.label}</span>
            </ToggleGroupItem>
          ))}
        </ToggleGroup>

        <div className="flex shrink-0 items-center gap-0.5">
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-8 w-8 p-0 text-muted-foreground"
            title="查找替换 Ctrl+F"
            onClick={() => setFindOpen((prev) => !prev)}
          >
            <Search className="size-4" />
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="hidden h-8 w-8 p-0 text-muted-foreground sm:flex"
            title={sidebarOpen ? '收起文档库' : '展开文档库'}
            onClick={() => setSidebarOpen((prev) => !prev)}
          >
            <PanelLeft className="size-4" />
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="hidden h-8 w-8 p-0 text-muted-foreground sm:flex"
            title={outlineOpen ? '收起大纲' : '展开大纲'}
            onClick={() => setOutlineOpen((prev) => !prev)}
          >
            <PanelRight className="size-4" />
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-8 w-8 p-0 text-muted-foreground"
            title={theme === 'dark' ? '切换到浅色' : '切换到深色'}
            onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
          >
            {theme === 'dark' ? <Sun className="size-4" /> : <Moon className="size-4" />}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-8 w-8 p-0 text-muted-foreground"
            title={focusMode ? '退出专注模式' : '专注模式'}
            onClick={() => {
              setFocusMode((prev) => !prev);
              if (!focusMode) setViewMode('edit');
            }}
          >
            {focusMode ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button type="button" size="sm" variant="outline" className="ml-1 h-8 gap-1.5 text-xs">
                <Download className="size-3.5" />
                <span className="hidden sm:inline">导出</span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={handleExportMd}>导出 Markdown（.md）</DropdownMenuItem>
              <DropdownMenuItem onClick={handleExportHtml}>导出 HTML（.html）</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <Button asChild size="sm" variant="ghost" className="h-8 w-8 p-0 text-muted-foreground" title="帮助与反馈">
            <Link to="/help" aria-label="帮助与反馈">
              <CircleHelp className="size-4" />
            </Link>
          </Button>
          <UserMenu user={user} onOpenAdmin={() => setAdminOpen(true)} />
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        {showSidebar && (
          <DocSidebar
            docs={docs}
            activeId={activeDoc.id}
            onSelect={setActiveId}
            onCreate={handleCreate}
            onImport={handleImportClick}
            onRename={handleRename}
            onDelete={handleDelete}
            onShare={(doc) => setShareDoc(doc)}
            syncMode={syncMode}
          />
        )}

        <div className="flex min-w-0 flex-1 flex-col">
          {viewMode !== 'preview' && <EditorToolbar onAction={handleAction} />}

          {findOpen && (
            <FindBar
              content={activeDoc.content}
              textareaRef={textareaRef}
              onChangeContent={updateContent}
              onClose={() => setFindOpen(false)}
            />
          )}

          <div ref={splitRef} className="relative flex min-h-0 flex-1">
            {viewMode !== 'preview' && (
              <div
                className={viewMode === 'split' ? 'min-w-0 shrink-0' : 'min-w-0 flex-1'}
                style={viewMode === 'split' ? { width: `${splitRatio}%` } : undefined}
              >
                <EditorPane
                  content={activeDoc.content}
                  textareaRef={textareaRef}
                  onChange={updateContent}
                  onScroll={handleEditorScroll}
                  onCursorChange={(index) => setCursor(getCursor(activeDoc.content, index))}
                  onAction={(action) => handleAction(action)}
                  onFind={() => setFindOpen(true)}
                  onSave={handleExportMd}
                  centered={focusMode}
                />
              </div>
            )}

            {viewMode === 'split' && (
              <div
                onMouseDown={startDrag}
                className="w-1.5 shrink-0 cursor-col-resize bg-border/60 transition-colors hover:bg-primary/50"
                title="拖动调整编辑与预览宽度"
              />
            )}

            {viewMode !== 'edit' && (
              <div className="min-w-0 flex-1 border-l border-border">
                <PreviewPane
                  content={activeDoc.content}
                  isDark={theme === 'dark'}
                  scrollRef={previewScrollRef}
                  contentRef={previewContentRef}
                />
              </div>
            )}
          </div>

          <StatusBar
            words={countWords(activeDoc.content)}
            chars={activeDoc.content.length}
            line={cursor.line}
            col={cursor.col}
            savedAt={savedAt}
            viewLabel={viewLabel}
            syncMode={syncMode}
            syncPhase={syncPhase}
            syncedAt={syncedAt}
            quota={quota}
          />
        </div>

        {showOutline && <OutlinePane headings={headings} onJump={jumpToHeading} />}
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept=".md,.markdown,.txt,text/markdown,text/plain"
        onChange={handleFileChange}
        className="hidden"
      />
      <Toaster theme={theme} />
      {adminOpen && <AdminPanel onClose={() => setAdminOpen(false)} />}
      <ShareDialog key={shareDoc?.id ?? 'none'} doc={shareDoc} open={shareDoc !== null} onClose={() => setShareDoc(null)} />
    </div>
  );
}
