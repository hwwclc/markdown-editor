// EXPORTS: ISyncSnapshot, IQuota, setUnauthorizedHandler, fetchSnapshot, syncWithServer, docsEqual, getLastSyncError
import type { IDoc } from './editor-store';
import { apiBase, loadToken } from './auth-store';

export interface IQuota {
  limit: number;
  used: number;
}

export interface ISyncSnapshot {
  rev: number;
  docs: IDoc[];
  deleted: Record<string, number>;
  quota: IQuota | null;
}

const TIMEOUT_MS = 6000;

// 浏览器里用同源相对路径；桌面版（mojian:// 协议）指向本机服务，服务未启动则退回本地模式
const ENDPOINT = `${apiBase()}/docs`;

let unauthorizedHandler: (() => void) | null = null;
let lastError = '';

/** 最近一次同步失败的原因（用于在界面上提示，如配额超限） */
export function getLastSyncError(): string {
  return lastError;
}

/** 登录失效（401）时的回调，由账户层注册，用来退回登录页 */
export function setUnauthorizedHandler(fn: (() => void) | null) {
  unauthorizedHandler = fn;
}

function readQuota(data: unknown): IQuota | null {
  if (data && typeof data === 'object' && 'quota' in data) {
    const q = (data as { quota?: IQuota | null }).quota;
    if (q && typeof q.limit === 'number' && typeof q.used === 'number') return q;
  }
  return null;
}

async function request(url: string, init?: RequestInit): Promise<ISyncSnapshot | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const token = loadToken();
    const res = await fetch(url, {
      ...init,
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(init?.headers ?? {}),
      },
    });
    if (res.status === 401) {
      // 只有带着令牌被拒才算登录失效；本机模式（无令牌）被拒就当服务不可用
      lastError = '登录已失效，请重新登录';
      if (token) unauthorizedHandler?.();
      return null;
    }
    if (!res.ok) {
      let message = `请求失败（${res.status}）`;
      try {
        const body = (await res.json()) as { error?: string };
        if (body && typeof body.error === 'string' && body.error) message = body.error;
      } catch {
        // 忽略无法解析的错误响应
      }
      lastError = message;
      return null;
    }
    const data = (await res.json()) as ISyncSnapshot;
    if (!data || !Array.isArray(data.docs)) {
      lastError = '返回数据格式不正确';
      return null;
    }
    lastError = '';
    return {
      rev: typeof data.rev === 'number' ? data.rev : 0,
      docs: data.docs,
      deleted: data.deleted && typeof data.deleted === 'object' ? data.deleted : {},
      quota: readQuota(data),
    };
  } catch {
    lastError = '无法连接到服务，将以本机缓存为准';
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** 读取服务端快照；接口不可用（桌面版 / 服务未启动）时返回 null */
export function fetchSnapshot(): Promise<ISyncSnapshot | null> {
  return request(ENDPOINT, { method: 'GET' });
}

/** 提交本地文档并取回合并后的权威快照；返回 null 表示走不通 */
export function syncWithServer(docs: IDoc[], deleted: Record<string, number>): Promise<ISyncSnapshot | null> {
  return request(`${ENDPOINT}/sync`, {
    method: 'POST',
    body: JSON.stringify({ docs, deleted }),
  });
}

export function docsEqual(a: IDoc[], b: IDoc[]): boolean {
  if (a.length !== b.length) return false;
  const map = new Map(b.map((doc) => [doc.id, doc]));
  return a.every((doc) => {
    const other = map.get(doc.id);
    return (
      !!other &&
      other.title === doc.title &&
      other.content === doc.content &&
      other.updatedAt === doc.updatedAt
    );
  });
}
