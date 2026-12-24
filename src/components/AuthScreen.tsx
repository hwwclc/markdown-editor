import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAuth } from '@/lib/auth-context';

export function AuthScreen() {
  const { login, register, enterOffline } = useAuth();
  // 桌面版是本地程序，服务可能没启动；给一条不登录也能用的退路
  const isDesktopShell = !/^https?:/i.test(window.location.protocol);
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [passcode, setPasscode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const switchMode = (next: 'login' | 'register') => {
    setMode(next);
    setError(null);
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setError(null);

    const name = username.trim();
    if (!name) {
      setError('请输入用户名');
      return;
    }
    if (mode === 'register') {
      if (password.length < 6) {
        setError('密码至少 6 位');
        return;
      }
      if (password !== confirm) {
        setError('两次输入的密码不一致');
        return;
      }
      if (!passcode) {
        setError('请输入注册口令或邀请码');
        return;
      }
    }

    setBusy(true);
    const message =
      mode === 'login' ? await login(name, password) : await register(name, password, passcode);
    setBusy(false);
    if (message) setError(message);
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-primary text-2xl font-semibold text-primary-foreground">
            墨
          </div>
          <h1 className="text-xl font-semibold text-foreground">墨笺</h1>
          <p className="mt-1 text-sm text-muted-foreground">每个账户的文档彼此独立</p>
        </div>

        <div className="rounded-xl border border-border bg-card p-6 shadow-sm">
          <div className="mb-5 grid grid-cols-2 gap-1 rounded-lg bg-muted p-1">
            <button
              type="button"
              onClick={() => switchMode('login')}
              className={`rounded-md py-1.5 text-sm transition-colors ${
                mode === 'login'
                  ? 'bg-background font-medium text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              登录
            </button>
            <button
              type="button"
              onClick={() => switchMode('register')}
              className={`rounded-md py-1.5 text-sm transition-colors ${
                mode === 'register'
                  ? 'bg-background font-medium text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              注册
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="auth-username">用户名</Label>
              <Input
                id="auth-username"
                value={username}
                autoComplete="username"
                placeholder="2–20 位中文、字母或数字"
                onChange={(event) => setUsername(event.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="auth-password">密码</Label>
              <Input
                id="auth-password"
                type="password"
                value={password}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                placeholder={mode === 'login' ? '请输入密码' : '至少 6 位'}
                onChange={(event) => setPassword(event.target.value)}
              />
            </div>

            {mode === 'register' && (
              <>
                <div className="space-y-1.5">
                  <Label htmlFor="auth-confirm">确认密码</Label>
                  <Input
                    id="auth-confirm"
                    type="password"
                    value={confirm}
                    autoComplete="new-password"
                    placeholder="再输入一次密码"
                    onChange={(event) => setConfirm(event.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="auth-passcode">注册口令 / 邀请码</Label>
                  <Input
                    id="auth-passcode"
                    value={passcode}
                    autoComplete="off"
                    placeholder="输入注册口令或一次性邀请码"
                    onChange={(event) => setPasscode(event.target.value)}
                  />
                </div>
              </>
            )}

            {error && (
              <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>
            )}

            <Button type="submit" className="w-full" disabled={busy}>
              {busy ? '请稍候…' : mode === 'login' ? '登录' : '注册并登录'}
            </Button>
          </form>

          {isDesktopShell && (
            <button
              type="button"
              onClick={enterOffline}
              className="mt-4 w-full text-center text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
            >
              墨笺服务没启动？先在本机使用（不登录）
            </button>
          )}

          <p className="mt-4 text-center text-xs text-muted-foreground">
            <Link to="/help" className="underline-offset-4 hover:text-foreground hover:underline">
              帮助与反馈
            </Link>
            <span className="mx-1.5">·</span>
            <a
              href="https://github.com/hwwclc"
              target="_blank"
              rel="noreferrer"
              className="underline-offset-4 hover:text-foreground hover:underline"
            >
              GitHub 主页
            </a>
          </p>
        </div>
      </div>
    </div>
  );
}

export function AuthLoadingScreen() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background">
      <p className="text-sm text-muted-foreground">正在确认登录状态…</p>
    </div>
  );
}
