import { useCallback, useEffect, useState } from 'react';
import { Copy, KeyRound, RefreshCw, Ticket, Trash2, X } from 'lucide-react';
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
import { apiRequest, type IAuthUser } from '@/lib/auth-store';
import { useAuth } from '@/lib/auth-context';

interface IAdminUserRow extends IAuthUser {
  docCount: number;
  charCount: number;
  byteSize: number;
  lastUpdatedAt: number;
}

interface IInviteRow {
  code: string;
  createdAt: number;
  usedBy: string | null;
  usedAt: number | null;
}

interface ISettingsState {
  passcode: string;
  invites: IInviteRow[];
}

interface IAdminDoc {
  id: string;
  title: string;
  content: string;
  updatedAt: number;
}

type PendingDelete =
  | { kind: 'user'; target: IAdminUserRow }
  | { kind: 'doc'; userId: string; doc: IAdminDoc }
  | null;

function formatTime(ts: number | null): string {
  if (!ts) return '—';
  return new Date(ts).toLocaleString('zh-CN', { hour12: false });
}

function formatBytes(bytes: number | null | undefined): string {
  const value = bytes ?? 0;
  if (!value) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let size = value;
  let index = 0;
  while (size >= 1024 && index < units.length - 1) {
    size /= 1024;
    index += 1;
  }
  return `${size.toFixed(size >= 100 || index === 0 ? 0 : 1)} ${units[index]}`;
}

export function AdminPanel({ onClose }: { onClose: () => void }) {
  const { user: me } = useAuth();
  const [rows, setRows] = useState<IAdminUserRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [docsMap, setDocsMap] = useState<Record<string, IAdminDoc[]>>({});
  const [openDocId, setOpenDocId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<PendingDelete>(null);
  const [busy, setBusy] = useState(false);

  const [settings, setSettings] = useState<ISettingsState | null>(null);
  const [passcodeDraft, setPasscodeDraft] = useState('');
  const [savingPasscode, setSavingPasscode] = useState(false);
  const [inviteCount, setInviteCount] = useState(1);
  const [generatingInvite, setGeneratingInvite] = useState(false);
  const [settingsMessage, setSettingsMessage] = useState<string | null>(null);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await apiRequest<{ users: IAdminUserRow[] }>('/admin/users');
    if (res.ok && res.data) setRows(res.data.users);
    else setError(res.error ?? '读取账户列表失败');
    setLoading(false);
  }, []);

  const loadSettings = useCallback(async () => {
    const res = await apiRequest<ISettingsState>('/admin/settings');
    if (res.ok && res.data) {
      setSettings(res.data);
      setPasscodeDraft(res.data.passcode);
    } else {
      setError(res.error ?? '读取注册设置失败');
    }
  }, []);

  // 首次进入直接拉一次（loading 初始就是 true，不需要同步 setState）
  useEffect(() => {
    let alive = true;
    void (async () => {
      const [usersRes, settingsRes] = await Promise.all([
        apiRequest<{ users: IAdminUserRow[] }>('/admin/users'),
        apiRequest<ISettingsState>('/admin/settings'),
      ]);
      if (!alive) return;
      if (usersRes.ok && usersRes.data) setRows(usersRes.data.users);
      else setError(usersRes.error ?? '读取账户列表失败');
      if (settingsRes.ok && settingsRes.data) {
        setSettings(settingsRes.data);
        setPasscodeDraft(settingsRes.data.passcode);
      }
      setLoading(false);
    })();
    return () => {
      alive = false;
    };
  }, []);

  const savePasscode = async () => {
    if (savingPasscode) return;
    const next = passcodeDraft.trim();
    if (next.length < 4 || next.length > 64) {
      setSettingsMessage('口令需为 4–64 位');
      return;
    }
    setSavingPasscode(true);
    setSettingsMessage(null);
    const res = await apiRequest('/admin/settings/passcode', { method: 'PUT', body: { passcode: next } });
    if (res.ok) {
      setSettings((prev) => (prev ? { ...prev, passcode: next } : prev));
      setSettingsMessage('长期注册口令已更新');
    } else {
      setSettingsMessage(res.error ?? '保存口令失败');
    }
    setSavingPasscode(false);
  };

  const generateInvites = async () => {
    if (generatingInvite) return;
    setGeneratingInvite(true);
    setSettingsMessage(null);
    const count = Math.min(Math.max(Math.floor(Number(inviteCount) || 1), 1), 10);
    const res = await apiRequest<{ codes: string[] }>('/admin/invites', { method: 'POST', body: { count } });
    if (res.ok && res.data) {
      await loadSettings();
      setSettingsMessage(`已生成 ${res.data.codes.length} 个一次性邀请码`);
    } else {
      setSettingsMessage(res.error ?? '生成邀请码失败');
    }
    setGeneratingInvite(false);
  };

  const deleteInvite = async (code: string) => {
    const res = await apiRequest(`/admin/invites/${encodeURIComponent(code)}`, { method: 'DELETE' });
    if (res.ok) {
      setSettings((prev) =>
        prev ? { ...prev, invites: prev.invites.filter((item) => item.code !== code) } : prev,
      );
    } else {
      setSettingsMessage(res.error ?? '删除邀请码失败');
    }
  };

  const copyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setSettingsMessage(`已复制邀请码 ${code}`);
    } catch {
      setSettingsMessage('复制失败，请手动选择复制');
    }
  };

  const toggleDocs = async (userId: string) => {
    if (openId === userId) {
      setOpenId(null);
      setOpenDocId(null);
      return;
    }
    setOpenId(userId);
    setOpenDocId(null);
    if (docsMap[userId]) return;
    const res = await apiRequest<{ store: { docs: IAdminDoc[] } }>(`/admin/users/${userId}/docs`);
    const docs = res.data?.store?.docs ?? null;
    if (docs) setDocsMap((prev) => ({ ...prev, [userId]: docs }));
    else setError(res.error ?? '读取文档失败');
  };

  const runDelete = async () => {
    if (!pendingDelete || busy) return;
    setBusy(true);
    setError(null);

    if (pendingDelete.kind === 'user') {
      const targetId = pendingDelete.target.id;
      const res = await apiRequest(`/admin/users/${targetId}`, { method: 'DELETE' });
      if (res.ok) {
        setRows((prev) => prev.filter((row) => row.id !== targetId));
        setDocsMap((prev) => {
          const next = { ...prev };
          delete next[targetId];
          return next;
        });
        if (openId === targetId) {
          setOpenId(null);
          setOpenDocId(null);
        }
      } else {
        setError(res.error ?? '删除账户失败');
      }
    } else {
      const { userId, doc } = pendingDelete;
      const res = await apiRequest(`/admin/users/${userId}/docs/${encodeURIComponent(doc.id)}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        setDocsMap((prev) => ({
          ...prev,
          [userId]: (prev[userId] ?? []).filter((item) => item.id !== doc.id),
        }));
        if (openDocId === doc.id) setOpenDocId(null);
      } else {
        setError(res.error ?? '删除文档失败');
      }
    }

    setBusy(false);
    setPendingDelete(null);
  };

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-4 backdrop-blur-sm">
        <div className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-border bg-card shadow-lg">
          <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
            <div>
              <h2 className="text-base font-semibold text-foreground">账户管理</h2>
              <p className="text-xs text-muted-foreground">
                查看各账户的文档；删除账户会连同它的全部文档一起清掉，不可恢复
              </p>
            </div>
            <div className="flex items-center gap-1">
              <Button variant="ghost" size="icon" onClick={() => void loadUsers()} title="刷新">
                <RefreshCw className="h-4 w-4" />
              </Button>
              <Button variant="ghost" size="icon" onClick={onClose} title="关闭">
                <X className="h-4 w-4" />
              </Button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto px-5 py-4">
            {error && (
              <p className="mb-3 rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
                {error}
              </p>
            )}

            {/* 长期注册口令 */}
            <section className="mb-4 rounded-lg border border-border bg-card px-4 py-3.5">
              <div className="mb-2 flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-muted-foreground" />
                <h3 className="text-sm font-semibold text-foreground">长期注册口令</h3>
              </div>
              <p className="mb-3 text-xs text-muted-foreground">
                新用户输入该口令即可注册；修改后立即生效，旧口令失效。
              </p>
              <div className="flex items-center gap-2">
                <Input
                  value={passcodeDraft}
                  onChange={(event) => setPasscodeDraft(event.target.value)}
                  placeholder="设置 4–64 位注册口令"
                  autoComplete="off"
                  className="max-w-sm"
                />
                <Button variant="outline" size="sm" disabled={savingPasscode} onClick={() => void savePasscode()}>
                  {savingPasscode ? '保存中…' : '保存口令'}
                </Button>
              </div>
            </section>

            {/* 一次性邀请码 */}
            <section className="mb-4 rounded-lg border border-border bg-card px-4 py-3.5">
              <div className="mb-2 flex items-center gap-2">
                <Ticket className="h-4 w-4 text-muted-foreground" />
                <h3 className="text-sm font-semibold text-foreground">一次性邀请码</h3>
              </div>
              <p className="mb-3 text-xs text-muted-foreground">
                每个邀请码只能成功注册一次，用完即作废；未使用的码可手动删除。
              </p>
              <div className="mb-3 flex items-center gap-2">
                <label className="text-xs text-muted-foreground">生成数量</label>
                <Input
                  type="number"
                  min={1}
                  max={10}
                  value={inviteCount}
                  onChange={(event) => setInviteCount(Number(event.target.value))}
                  className="w-20"
                />
                <Button variant="outline" size="sm" disabled={generatingInvite} onClick={() => void generateInvites()}>
                  {generatingInvite ? '生成中…' : '生成邀请码'}
                </Button>
              </div>

              {settingsMessage && (
                <p className="mb-2 rounded-md bg-muted px-3 py-1.5 text-xs text-muted-foreground">
                  {settingsMessage}
                </p>
              )}

              {!settings || settings.invites.length === 0 ? (
                <p className="text-xs text-muted-foreground">还没有邀请码。</p>
              ) : (
                <ul className="space-y-2">
                  {settings.invites.map((invite) => {
                    const used = invite.usedBy !== null;
                    const usedName = used
                      ? rows.find((row) => row.id === invite.usedBy)?.username ?? invite.usedBy
                      : null;
                    return (
                      <li
                        key={invite.code}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-muted/30 px-3 py-2"
                      >
                        <div className="min-w-0">
                          <p className="font-mono text-sm text-foreground">{invite.code}</p>
                          <p className="text-xs text-muted-foreground">
                            {used ? (
                              <>
                                已被「{usedName}」使用 · {formatTime(invite.usedAt)}
                              </>
                            ) : (
                              <>未使用 · 生成于 {formatTime(invite.createdAt)}</>
                            )}
                          </p>
                        </div>
                        <div className="flex items-center gap-1">
                          <Button variant="ghost" size="icon" title="复制" onClick={() => void copyCode(invite.code)}>
                            <Copy className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            title={used ? '已使用的邀请码不可删除' : '删除邀请码'}
                            disabled={used}
                            className="text-destructive hover:text-destructive"
                            onClick={() => void deleteInvite(invite.code)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            {loading ? (
              <p className="py-8 text-center text-sm text-muted-foreground">正在读取账户…</p>
            ) : rows.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">还没有任何账户</p>
            ) : (
              <ul className="space-y-2.5">
                {rows.map((row) => {
                  const isMe = row.id === me?.id;
                  const docs = docsMap[row.id] ?? [];
                  const expanded = openId === row.id;
                  return (
                    <li key={row.id} className="rounded-lg border border-border">
                      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="truncate text-sm font-medium text-foreground">
                              {row.username}
                            </span>
                            {row.role === 'admin' && (
                              <span className="rounded bg-primary/10 px-1.5 py-0.5 text-[10px] text-primary">
                                管理员
                              </span>
                            )}
                            {isMe && (
                              <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
                                当前登录
                              </span>
                            )}
                          </div>
                          <p className="mt-1 text-xs text-muted-foreground">
                            {row.docCount} 篇 · {row.charCount} 字 · 占用 {formatBytes(row.byteSize)} · 注册于{' '}
                            {formatTime(row.createdAt)} · 最后登录 {formatTime(row.lastLoginAt)}
                          </p>
                        </div>

                        <div className="flex items-center gap-2">
                          <Button variant="outline" size="sm" onClick={() => void toggleDocs(row.id)}>
                            {expanded ? '收起文档' : '查看文档'}
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            className="text-destructive hover:text-destructive"
                            disabled={isMe}
                            title={isMe ? '不能删除当前登录的账户' : undefined}
                            onClick={() => setPendingDelete({ kind: 'user', target: row })}
                          >
                            删除账户
                          </Button>
                        </div>
                      </div>

                      {expanded && (
                        <div className="border-t border-border bg-muted/30 px-4 py-3">
                          {docs.length === 0 ? (
                            <p className="text-sm text-muted-foreground">这个账户没有文档</p>
                          ) : (
                            <ul className="space-y-2">
                              {docs.map((doc) => {
                                const docOpen = openDocId === doc.id;
                                return (
                                  <li key={doc.id} className="rounded-md border border-border bg-card">
                                    <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                                      <div className="min-w-0">
                                        <p className="truncate text-sm text-foreground">{doc.title}</p>
                                        <p className="text-xs text-muted-foreground">
                                          {doc.content.length} 字 · 最后修改 {formatTime(doc.updatedAt)}
                                        </p>
                                      </div>
                                      <div className="flex items-center gap-2">
                                        <Button
                                          variant="ghost"
                                          size="sm"
                                          onClick={() => setOpenDocId(docOpen ? null : doc.id)}
                                        >
                                          {docOpen ? '收起' : '查看内容'}
                                        </Button>
                                        <Button
                                          variant="ghost"
                                          size="sm"
                                          className="text-destructive hover:text-destructive"
                                          onClick={() =>
                                            setPendingDelete({ kind: 'doc', userId: row.id, doc })
                                          }
                                        >
                                          删除
                                        </Button>
                                      </div>
                                    </div>
                                    {docOpen && (
                                      <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-words border-t border-border px-3 py-2 text-xs leading-relaxed text-muted-foreground">
                                        {doc.content || '（空文档）'}
                                      </pre>
                                    )}
                                  </li>
                                );
                              })}
                            </ul>
                          )}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      </div>

      <AlertDialog
        open={pendingDelete !== null}
        onOpenChange={(open) => {
          if (!open) setPendingDelete(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {pendingDelete?.kind === 'doc' ? '删除这篇文档？' : '删除这个账户？'}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {pendingDelete?.kind === 'doc'
                ? `将从「${pendingDelete.doc.title}」所属账户中永久删除这篇文档，该设备下次同步时也会被移除。`
                : pendingDelete
                  ? `将永久删除账户「${pendingDelete.target.username}」及其全部 ${pendingDelete.target.docCount} 篇文档，无法恢复。`
                  : ''}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>取消</AlertDialogCancel>
            <AlertDialogAction
              disabled={busy}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={(event) => {
                event.preventDefault();
                void runDelete();
              }}
            >
              {busy ? '删除中…' : '确认删除'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
