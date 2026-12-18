// EXPORTS: IAuthUser, loadToken, saveToken, loadUser, saveUser, loadOffline, saveOffline, apiBase, apiRequest, IApiResult
const BASE_NS = 'mzmd-editor';
const TOKEN_KEY = `${BASE_NS}:token`;
const USER_KEY = `${BASE_NS}:user`;
const OFFLINE_KEY = `${BASE_NS}:offline`;

export interface IAuthUser {
  id: string;
  username: string;
  role: 'user' | 'admin';
  createdAt: number;
  lastLoginAt: number | null;
}

export function loadToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function saveToken(token: string | null) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* 隐私模式静默降级 */
  }
}

export function loadUser(): IAuthUser | null {
  try {
    const raw = localStorage.getItem(USER_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as IAuthUser;
    if (parsed && typeof parsed.id === 'string' && typeof parsed.username === 'string') return parsed;
  } catch {
    /* ignore */
  }
  return null;
}

export function saveUser(user: IAuthUser | null) {
  try {
    if (user) localStorage.setItem(USER_KEY, JSON.stringify(user));
    else localStorage.removeItem(USER_KEY);
  } catch {
    /* ignore */
  }
}

/** 桌面版在服务没启动时的退路：先不登录，只在本机用 */
export function loadOffline(): boolean {
  try {
    return localStorage.getItem(OFFLINE_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveOffline(on: boolean) {
  try {
    if (on) localStorage.setItem(OFFLINE_KEY, '1');
    else localStorage.removeItem(OFFLINE_KEY);
  } catch {
    /* ignore */
  }
}

/** 浏览器里用同源相对路径；桌面版（mojian:// 协议）指向本机服务 */
export function apiBase(): string {
  if (/^https?:/i.test(window.location.protocol)) return '/api';
  return 'https://localhost:27841/api';
}

export interface IApiResult<T> {
  ok: boolean;
  status: number;
  data: T | null;
  error: string | null;
}

const TIMEOUT_MS = 15000;

/** 统一的接口调用：自动带上登录令牌，失败时把服务端的中文错误带回来 */
export async function apiRequest<T>(
  pathname: string,
  init?: { method?: string; body?: unknown },
): Promise<IApiResult<T>> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    const token = loadToken();
    if (token) headers.Authorization = `Bearer ${token}`;

    const res = await fetch(`${apiBase()}${pathname}`, {
      method: init?.method ?? 'GET',
      headers,
      body: init?.body === undefined ? undefined : JSON.stringify(init.body),
      signal: controller.signal,
    });

    let data: unknown = null;
    try {
      data = await res.json();
    } catch {
      data = null;
    }

    if (!res.ok) {
      const message =
        data && typeof data === 'object' && 'error' in data
          ? String((data as { error: unknown }).error)
          : `请求失败（${res.status}）`;
      return { ok: false, status: res.status, data: null, error: message };
    }
    return { ok: true, status: res.status, data: (data as T) ?? null, error: null };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      data: null,
      error: err instanceof Error && err.name === 'AbortError' ? '连接超时' : '连不上服务',
    };
  } finally {
    clearTimeout(timer);
  }
}
