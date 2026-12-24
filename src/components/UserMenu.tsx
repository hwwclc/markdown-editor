import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Code2, LifeBuoy } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { apiRequest, type IAuthUser } from '@/lib/auth-store';
import { useAuth } from '@/lib/auth-context';

export function UserMenu({ user, onOpenAdmin }: { user: IAuthUser; onOpenAdmin: () => void }) {
  const { logout, applyUser } = useAuth();
  const isLocal = user.id === 'local';
  const [pwdOpen, setPwdOpen] = useState(false);
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const resetPwd = () => {
    setOldPassword('');
    setNewPassword('');
    setConfirm('');
    setError(null);
  };

  const submitPwd = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setError(null);
    if (newPassword.length < 6) {
      setError('新密码至少 6 位');
      return;
    }
    if (newPassword !== confirm) {
      setError('两次输入的新密码不一致');
      return;
    }
    setBusy(true);
    const res = await apiRequest<{ user: IAuthUser }>('/auth/password', {
      method: 'POST',
      body: { oldPassword, newPassword },
    });
    setBusy(false);
    if (!res.ok || !res.data?.user) {
      setError(res.error ?? '修改失败');
      return;
    }
    applyUser(res.data.user);
    resetPwd();
    setPwdOpen(false);
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="sm" className="gap-1.5">
            <span className="max-w-24 truncate">{user.username}</span>
            {user.role === 'admin' && (
              <span className="rounded bg-primary/10 px-1 text-[10px] text-primary">管理员</span>
            )}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-44">
          <DropdownMenuLabel className="truncate">
            {isLocal ? '本机模式（未登录）' : `已登录：${user.username}`}
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          {user.role === 'admin' && (
            <DropdownMenuItem onClick={onOpenAdmin}>账户管理</DropdownMenuItem>
          )}
          {!isLocal && (
            <DropdownMenuItem
              onClick={() => {
                resetPwd();
                setPwdOpen(true);
              }}
            >
              修改密码
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem asChild>
            <Link to="/help">
              <LifeBuoy className="size-4" />
              帮助与反馈
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <a href="https://github.com/hwwclc" target="_blank" rel="noreferrer">
              <Code2 className="size-4" />
              作者 GitHub 主页
            </a>
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={() => void logout()}>
            {isLocal ? '登录账户' : '退出登录'}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={pwdOpen} onOpenChange={setPwdOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>修改密码</DialogTitle>
            <DialogDescription>修改后其他设备上的登录会失效。</DialogDescription>
          </DialogHeader>
          <form onSubmit={submitPwd} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="pwd-old">原密码</Label>
              <Input
                id="pwd-old"
                type="password"
                value={oldPassword}
                autoComplete="current-password"
                onChange={(event) => setOldPassword(event.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pwd-new">新密码</Label>
              <Input
                id="pwd-new"
                type="password"
                value={newPassword}
                autoComplete="new-password"
                placeholder="至少 6 位"
                onChange={(event) => setNewPassword(event.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pwd-confirm">确认新密码</Label>
              <Input
                id="pwd-confirm"
                type="password"
                value={confirm}
                autoComplete="new-password"
                onChange={(event) => setConfirm(event.target.value)}
              />
            </div>
            {error && (
              <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>
            )}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setPwdOpen(false)}>
                取消
              </Button>
              <Button type="submit" disabled={busy}>
                {busy ? '保存中…' : '保存'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
