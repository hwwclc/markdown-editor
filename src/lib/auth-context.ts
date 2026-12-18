import { createContext, useContext } from 'react';
import type { IAuthUser } from './auth-store';

export interface IAuthContextValue {
  user: IAuthUser | null;
  loading: boolean;
  /** 桌面版服务没开时的退路：先不登录，只在本机用 */
  offline: boolean;
  enterOffline: () => void;
  /** 返回 null 表示成功，否则返回要展示给用户的中文错误 */
  login: (username: string, password: string) => Promise<string | null>;
  register: (username: string, password: string, passcode: string) => Promise<string | null>;
  logout: () => Promise<void>;
  applyUser: (user: IAuthUser) => void;
}

export const AuthContext = createContext<IAuthContextValue | null>(null);

export function useAuth(): IAuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth 必须在 AuthProvider 内使用');
  return ctx;
}
