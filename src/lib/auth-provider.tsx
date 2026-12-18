import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  apiRequest,
  loadOffline,
  loadToken,
  loadUser,
  saveOffline,
  saveToken,
  saveUser,
  type IAuthUser,
} from './auth-store';
import { setUnauthorizedHandler } from './sync-store';
import { AuthContext, type IAuthContextValue } from './auth-context';

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<IAuthUser | null>(() => loadUser());
  const [offline, setOffline] = useState<boolean>(() => loadOffline());
  // 有令牌才需要等服务端确认；没有令牌时直接就是未登录态
  const [loading, setLoading] = useState<boolean>(() => !!loadToken());

  const clearSession = useCallback(() => {
    saveToken(null);
    saveUser(null);
    saveOffline(false);
    setUser(null);
    setOffline(false);
  }, []);

  const applyUser = useCallback((next: IAuthUser) => {
    saveUser(next);
    setUser(next);
  }, []);

  const enterOffline = useCallback(() => {
    saveOffline(true);
    setOffline(true);
  }, []);

  // 文档接口返回 401 时（令牌过期 / 管理员删掉了这个账户）直接退回登录页
  useEffect(() => {
    setUnauthorizedHandler(() => clearSession());
    return () => setUnauthorizedHandler(null);
  }, [clearSession]);

  // 启动时用本地令牌换一次服务端确认
  useEffect(() => {
    if (!loadToken()) return;
    let cancelled = false;
    void (async () => {
      const res = await apiRequest<{ user: IAuthUser }>('/auth/me');
      if (cancelled) return;
      if (res.ok && res.data?.user) {
        applyUser(res.data.user);
      } else if (res.status === 401) {
        clearSession();
      }
      // status === 0（服务连不上）时保留本地缓存的登录态，避免断网就被迫登出
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [applyUser, clearSession]);

  const login = useCallback(
    async (username: string, password: string) => {
      const res = await apiRequest<{ token: string; user: IAuthUser }>('/auth/login', {
        method: 'POST',
        body: { username, password },
      });
      if (!res.ok || !res.data?.token || !res.data.user) return res.error ?? '登录失败';
      saveToken(res.data.token);
      saveOffline(false);
      setOffline(false);
      applyUser(res.data.user);
      return null;
    },
    [applyUser],
  );

  const register = useCallback(
    async (username: string, password: string, passcode: string) => {
      const res = await apiRequest<{ token: string; user: IAuthUser }>('/auth/register', {
        method: 'POST',
        body: { username, password, passcode },
      });
      if (!res.ok || !res.data?.token || !res.data.user) return res.error ?? '注册失败';
      saveToken(res.data.token);
      saveOffline(false);
      setOffline(false);
      applyUser(res.data.user);
      return null;
    },
    [applyUser],
  );

  const logout = useCallback(async () => {
    await apiRequest('/auth/logout', { method: 'POST' });
    clearSession();
  }, [clearSession]);

  const value = useMemo<IAuthContextValue>(
    () => ({ user, loading, offline, enterOffline, login, register, logout, applyUser }),
    [user, loading, offline, enterOffline, login, register, logout, applyUser],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
