// 文档分享：生成/撤销只读分享链接，公开页读取无需登录
import { apiRequest } from './auth-store';

export interface IShareState {
  shared: boolean;
  token: string | null;
}

export interface IPublicShare {
  title: string;
  content: string;
  updatedAt: number;
}

/** 拼成可直接打开的完整链接；桌面壳内指向本机服务，浏览器用当前源 */
export function shareLink(token: string): string {
  const shell = !/^https?:/i.test(window.location.protocol);
  const base = shell ? 'https://localhost:27841' : window.location.origin;
  return `${base}/share/${token}`;
}

export function getShare(docId: string) {
  return apiRequest<IShareState>(`/docs/${encodeURIComponent(docId)}/share`);
}

export function createShare(docId: string) {
  return apiRequest<{ token: string }>(`/docs/${encodeURIComponent(docId)}/share`, { method: 'PUT' });
}

export function revokeShare(docId: string) {
  return apiRequest(`/docs/${encodeURIComponent(docId)}/share`, { method: 'DELETE' });
}

export function fetchPublicShare(token: string) {
  return apiRequest<IPublicShare>(`/share/${encodeURIComponent(token)}`);
}
