// 墨笺账户与文档服务（dev server 中间件，挂载在 /api）
//
// 公开接口
//   POST /auth/register   { username, password, passcode }
//   POST /auth/login      { username, password }
//   GET  /auth/ping       探活（不需要登录）
// 登录后
//   GET  /auth/me
//   POST /auth/logout
//   POST /auth/password   { oldPassword, newPassword }
//   GET  /docs            当前账户的快照 { rev, docs, deleted }
//   POST /docs/sync       { docs, deleted } → 合并后的权威快照
// 管理员（role = admin）
//   GET    /admin/users
//   GET    /admin/users/:id/docs
//   DELETE /admin/users/:id
//   DELETE /admin/users/:id/docs/:docId
//
// 存储：data/users.json、data/sessions.json、data/docs/<userId>.json
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';

/**
 * 初始注册口令：优先取环境变量 MOJIAN_REGISTER_PASSCODE；
 * 未设置时首次启动随机生成，落盘到 data/settings.json 并写一份 data/注册口令.txt 供查看。
 * 代码里不留公开默认值，避免照 README 部署的人用同一个口令对外开放注册。
 */
const ENV_PASSCODE = (process.env.MOJIAN_REGISTER_PASSCODE || '').trim();

const SESSION_TTL = 30 * 24 * 60 * 60 * 1000;
const TOMBSTONE_TTL = 30 * 24 * 60 * 60 * 1000;
const MAX_BODY = 32 * 1024 * 1024;
/** 普通账户空间上限 1GiB；管理员不限 */
const QUOTA_BYTES = 1024 * 1024 * 1024;

export interface IUserRecord {
  id: string;
  username: string;
  usernameKey: string;
  role: 'user' | 'admin';
  salt: string;
  hash: string;
  createdAt: number;
  lastLoginAt: number | null;
}

interface ISessionRecord {
  userId: string;
  createdAt: number;
  expiresAt: number;
}

export interface IStoredDoc {
  id: string;
  title: string;
  content: string;
  updatedAt: number;
}

interface IStoreShape {
  rev: number;
  docs: IStoredDoc[];
  deleted: Record<string, number>;
}

export interface IPublicUser {
  id: string;
  username: string;
  role: 'user' | 'admin';
  createdAt: number;
  lastLoginAt: number | null;
}

export interface IInviteCode {
  code: string;
  createdAt: number;
  usedBy: string | null;
  usedAt: number | null;
}

export interface IShareRecord {
  token: string;
  userId: string;
  docId: string;
  createdAt: number;
}

interface ISettings {
  passcode: string;
  invites: IInviteCode[];
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB'];
  let value = bytes / 1024;
  let index = 0;
  while (value >= 1024 && index < units.length - 1) {
    value /= 1024;
    index += 1;
  }
  return `${value.toFixed(1)} ${units[index]}`;
}

function toPublicUser(user: IUserRecord): IPublicUser {
  return {
    id: user.id,
    username: user.username,
    role: user.role,
    createdAt: user.createdAt,
    lastLoginAt: user.lastLoginAt,
  };
}

// ── 通用读写 ────────────────────────────────────────────────────────────
function readJson<T>(file: string, fallback: T): T {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf-8')) as T;
  } catch {
    return fallback;
  }
}

function writeJson(file: string, data: unknown) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf-8');
  fs.renameSync(tmp, file);
}

function hashPassword(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

function verifyPassword(password: string, salt: string, hash: string): boolean {
  const candidate = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(hash, 'hex');
  if (candidate.length !== expected.length) return false;
  return crypto.timingSafeEqual(candidate, expected);
}

function normalizeUsername(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const name = raw.trim();
  if (name.length < 2 || name.length > 20) return null;
  if (!/^[一-龥A-Za-z0-9_-]+$/.test(name)) return null;
  return name;
}

function sendJson(res: ServerResponse, code: number, payload: unknown) {
  res.statusCode = code;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.end(JSON.stringify(payload));
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(new Error('payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf-8')));
    req.on('error', reject);
  });
}

async function readJsonBody<T>(req: IncomingMessage): Promise<T | null> {
  try {
    return JSON.parse(await readBody(req)) as T;
  } catch {
    return null;
  }
}

// ── 中间件 ──────────────────────────────────────────────────────────────
export function createApiMiddleware(rootDir: string) {
  const dataDir = path.join(rootDir, 'data');
  const docsDir = path.join(dataDir, 'docs');
  const usersFile = path.join(dataDir, 'users.json');
  const sessionsFile = path.join(dataDir, 'sessions.json');
  const legacyFile = path.join(dataDir, 'docs.json');
  const adminCredFile = path.join(dataDir, '管理员初始密码.txt');
  const passcodeFile = path.join(dataDir, '注册口令.txt');

  const loadUsers = (): IUserRecord[] => {
    const parsed = readJson<{ users?: IUserRecord[] }>(usersFile, {});
    return Array.isArray(parsed.users) ? parsed.users : [];
  };
  const saveUsers = (users: IUserRecord[]) => writeJson(usersFile, { users });

  const loadSessions = (): Record<string, ISessionRecord> => {
    const parsed = readJson<{ sessions?: Record<string, ISessionRecord> }>(sessionsFile, {});
    return parsed.sessions && typeof parsed.sessions === 'object' ? parsed.sessions : {};
  };
  const saveSessions = (sessions: Record<string, ISessionRecord>) => writeJson(sessionsFile, { sessions });

  const userDocsFile = (userId: string) => path.join(docsDir, `${userId}.json`);

  const readStore = (userId: string): IStoreShape => {
    const parsed = readJson<Partial<IStoreShape>>(userDocsFile(userId), {});
    return {
      rev: typeof parsed.rev === 'number' ? parsed.rev : 0,
      docs: Array.isArray(parsed.docs) ? (parsed.docs as IStoredDoc[]) : [],
      deleted: parsed.deleted && typeof parsed.deleted === 'object' ? parsed.deleted : {},
    };
  };

  const writeStore = (userId: string, store: IStoreShape) => writeJson(userDocsFile(userId), store);

  const settingsFile = path.join(dataDir, 'settings.json');
  const loadSettings = (): ISettings => {
    const parsed = readJson<Partial<ISettings>>(settingsFile, {});
    return {
      passcode: typeof parsed.passcode === 'string' ? parsed.passcode.trim() : '',
      invites: Array.isArray(parsed.invites) ? parsed.invites : [],
    };
  };
  const saveSettings = (settings: ISettings) => writeJson(settingsFile, settings);

  /** 保证注册口令已落盘：settings.json 里没有就生成一个（环境变量优先），并写提示文件 */
  const ensurePasscode = (): ISettings => {
    const settings = loadSettings();
    if (settings.passcode) return settings;
    const passcode = ENV_PASSCODE || crypto.randomBytes(9).toString('base64url');
    const next: ISettings = { ...settings, passcode };
    saveSettings(next);
    if (!ENV_PASSCODE) {
      fs.writeFileSync(
        passcodeFile,
        `墨笺注册口令\n\n口令：${passcode}\n\n新账户注册时填入此口令，管理员可在后台随时修改。\n本文件可删除，口令同时存在 data/settings.json。\n`,
        'utf-8',
      );
    }
    return next;
  };

  const sharesFile = path.join(dataDir, 'shares.json');
  const loadShares = (): IShareRecord[] => {
    const parsed = readJson<{ shares?: IShareRecord[] }>(sharesFile, {});
    return Array.isArray(parsed.shares) ? parsed.shares : [];
  };
  const saveShares = (shares: IShareRecord[]) => writeJson(sharesFile, { shares });

  const docBytes = (doc: IStoredDoc): number =>
    Buffer.byteLength(doc.title || '', 'utf8') + Buffer.byteLength(doc.content || '', 'utf8');
  const storeBytes = (store: IStoreShape): number =>
    store.docs.reduce((sum, doc) => sum + docBytes(doc), 0);

  const newUserId = () => `u-${crypto.randomBytes(8).toString('hex')}`;

  // 首次启动：建管理员账户，并把旧的全局共享文档归到管理员名下（不丢数据）
  let bootstrapped = false;
  const ensureBootstrap = () => {
    if (bootstrapped) return;
    bootstrapped = true;
    ensurePasscode();
    const users = loadUsers();
    if (users.some((user) => user.role === 'admin')) return;

    const password = crypto.randomBytes(12).toString('base64url');
    const salt = crypto.randomBytes(16).toString('hex');
    const admin: IUserRecord = {
      id: newUserId(),
      username: 'admin',
      usernameKey: 'admin',
      role: 'admin',
      salt,
      hash: hashPassword(password, salt),
      createdAt: Date.now(),
      lastLoginAt: null,
    };
    users.push(admin);
    saveUsers(users);

    fs.mkdirSync(dataDir, { recursive: true });
    fs.writeFileSync(
      adminCredFile,
      `墨笺管理员账户\n\n用户名：admin\n初始密码：${password}\n\n登录后请尽快在右上角菜单里修改密码。\n本文件可删除，密码只存哈希，无法找回。\n`,
      'utf-8',
    );

    if (fs.existsSync(legacyFile)) {
      fs.mkdirSync(docsDir, { recursive: true });
      fs.copyFileSync(legacyFile, userDocsFile(admin.id));
      fs.renameSync(legacyFile, path.join(dataDir, 'docs.legacy.json'));
    }
  };

  const issueSession = (userId: string): string => {
    const token = crypto.randomBytes(32).toString('hex');
    const sessions = loadSessions();
    const now = Date.now();
    for (const [key, record] of Object.entries(sessions)) {
      if (record.expiresAt < now) delete sessions[key];
    }
    sessions[token] = { userId, createdAt: now, expiresAt: now + SESSION_TTL };
    saveSessions(sessions);
    return token;
  };

  const authenticate = (req: IncomingMessage): IUserRecord | null => {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    if (!token) return null;
    const sessions = loadSessions();
    const record = sessions[token];
    if (!record) return null;
    if (record.expiresAt < Date.now()) {
      delete sessions[token];
      saveSessions(sessions);
      return null;
    }
    return loadUsers().find((user) => user.id === record.userId) ?? null;
  };

  const intersect = (
    incoming: IStoredDoc[],
    current: IStoreShape,
  ): { docs: IStoredDoc[]; changed: boolean } => {
    const map = new Map(current.docs.map((doc) => [doc.id, doc]));
    let changed = false;

    for (const doc of incoming) {
      if (!doc || typeof doc.id !== 'string' || typeof doc.content !== 'string') continue;
      const tomb = current.deleted[doc.id];
      if (typeof tomb === 'number' && tomb >= doc.updatedAt) continue;
      const exist = map.get(doc.id);
      if (!exist || doc.updatedAt > exist.updatedAt) {
        map.set(doc.id, {
          id: doc.id,
          title: typeof doc.title === 'string' ? doc.title : '未命名文档',
          content: doc.content,
          updatedAt: typeof doc.updatedAt === 'number' ? doc.updatedAt : Date.now(),
        });
        changed = true;
      }
    }
    return { docs: [...map.values()], changed };
  };

  const summarize = (userId: string) => {
    const store = readStore(userId);
    const charCount = store.docs.reduce((sum, doc) => sum + (doc.content?.length ?? 0), 0);
    const lastUpdatedAt = store.docs.reduce((max, doc) => Math.max(max, doc.updatedAt || 0), 0);
    return { docCount: store.docs.length, charCount, lastUpdatedAt, byteSize: storeBytes(store) };
  };

  const deleteUserData = (userId: string) => {
    fs.rmSync(userDocsFile(userId), { force: true });
    const sessions = loadSessions();
    for (const [key, record] of Object.entries(sessions)) {
      if (record.userId === userId) delete sessions[key];
    }
    saveSessions(sessions);
    const shares = loadShares().filter((share) => share.userId !== userId);
    saveShares(shares);
  };

  return function apiMiddleware(req: IncomingMessage, res: ServerResponse) {
    const url = decodeURIComponent((req.url || '/').split('?')[0]).replace(/\/+$/, '') || '/';
    const method = (req.method || 'GET').toUpperCase();

    if (method === 'OPTIONS') {
      sendJson(res, 204, {});
      return;
    }

    void (async () => {
      ensureBootstrap();

      if (url === '/auth/ping' && method === 'GET') {
        sendJson(res, 200, { ok: true });
        return;
      }

      // ── 公开：注册 / 登录 ──
      if (url === '/auth/register' && method === 'POST') {
        const body = await readJsonBody<{ username?: unknown; password?: unknown; passcode?: unknown }>(req);
        if (!body) {
          sendJson(res, 400, { error: '请求格式不正确' });
          return;
        }
        const codeInput = typeof body.passcode === 'string' ? body.passcode : '';
        const settings = ensurePasscode();
        let invite: IInviteCode | null = null;
        if (codeInput !== settings.passcode) {
          invite = settings.invites.find((item) => item.code === codeInput && !item.usedBy) ?? null;
          if (!invite) {
            sendJson(res, 403, { error: '注册口令或邀请码不正确' });
            return;
          }
        }
        const username = normalizeUsername(body.username);
        if (!username) {
          sendJson(res, 400, { error: '用户名需为 2–20 位中文、字母、数字、下划线或连字符' });
          return;
        }
        const password = typeof body.password === 'string' ? body.password : '';
        if (password.length < 6) {
          sendJson(res, 400, { error: '密码至少 6 位' });
          return;
        }
        const users = loadUsers();
        const usernameKey = username.toLowerCase();
        if (users.some((user) => user.usernameKey === usernameKey)) {
          sendJson(res, 409, { error: '该用户名已被占用' });
          return;
        }
        const salt = crypto.randomBytes(16).toString('hex');
        const user: IUserRecord = {
          id: newUserId(),
          username,
          usernameKey,
          role: 'user',
          salt,
          hash: hashPassword(password, salt),
          createdAt: Date.now(),
          lastLoginAt: Date.now(),
        };
        users.push(user);
        saveUsers(users);
        // 一次性邀请码在账户创建成功后才核销
        if (invite) {
          invite.usedBy = user.id;
          invite.usedAt = Date.now();
          saveSettings(settings);
        }
        sendJson(res, 201, { token: issueSession(user.id), user: toPublicUser(user) });
        return;
      }

      if (url === '/auth/login' && method === 'POST') {
        const body = await readJsonBody<{ username?: unknown; password?: unknown }>(req);
        if (!body) {
          sendJson(res, 400, { error: '请求格式不正确' });
          return;
        }
        const username = typeof body.username === 'string' ? body.username.trim() : '';
        const password = typeof body.password === 'string' ? body.password : '';
        const users = loadUsers();
        const user = users.find((item) => item.usernameKey === username.toLowerCase());
        if (!user || !verifyPassword(password, user.salt, user.hash)) {
          sendJson(res, 401, { error: '用户名或密码不正确' });
          return;
        }
        user.lastLoginAt = Date.now();
        saveUsers(users);
        sendJson(res, 200, { token: issueSession(user.id), user: toPublicUser(user) });
        return;
      }

      // ── 公开：只读分享页（无需登录）──
      const shareMatch = url.match(/^\/share\/([^/]+)$/);
      if (shareMatch && method === 'GET') {
        const shares = loadShares();
        const share = shares.find((item) => item.token === shareMatch[1]);
        if (!share) {
          sendJson(res, 404, { error: '分享链接不存在或已被收回' });
          return;
        }
        const store = readStore(share.userId);
        const doc = store.docs.find((item) => item.id === share.docId);
        if (!doc) {
          sendJson(res, 404, { error: '文档已不存在' });
          return;
        }
        sendJson(res, 200, { title: doc.title, content: doc.content, updatedAt: doc.updatedAt });
        return;
      }

      // ── 以下需要登录 ──
      const me = authenticate(req);
      if (!me) {
        sendJson(res, 401, { error: '未登录或登录已过期' });
        return;
      }

      if (url === '/auth/me' && method === 'GET') {
        sendJson(res, 200, { user: toPublicUser(me) });
        return;
      }

      if (url === '/auth/logout' && method === 'POST') {
        const header = req.headers.authorization || '';
        const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
        const sessions = loadSessions();
        if (token && sessions[token]) {
          delete sessions[token];
          saveSessions(sessions);
        }
        sendJson(res, 200, { ok: true });
        return;
      }

      if (url === '/auth/password' && method === 'POST') {
        const body = await readJsonBody<{ oldPassword?: unknown; newPassword?: unknown }>(req);
        const oldPassword = typeof body?.oldPassword === 'string' ? body.oldPassword : '';
        const newPassword = typeof body?.newPassword === 'string' ? body.newPassword : '';
        if (!body || newPassword.length < 6) {
          sendJson(res, 400, { error: '新密码至少 6 位' });
          return;
        }
        const users = loadUsers();
        const target = users.find((user) => user.id === me.id);
        if (!target || !verifyPassword(oldPassword, target.salt, target.hash)) {
          sendJson(res, 401, { error: '原密码不正确' });
          return;
        }
        target.salt = crypto.randomBytes(16).toString('hex');
        target.hash = hashPassword(newPassword, target.salt);
        saveUsers(users);

        // 改密后踢掉其他设备的会话，仅保留当前
        const header = req.headers.authorization || '';
        const currentToken = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
        const sessions = loadSessions();
        for (const [key, record] of Object.entries(sessions)) {
          if (record.userId === me.id && key !== currentToken) delete sessions[key];
        }
        saveSessions(sessions);

        sendJson(res, 200, { user: toPublicUser(target) });
        return;
      }

      // ── 当前账户的文档 ──
      if (url === '/docs' && method === 'GET') {
        const store = readStore(me.id);
        const quota =
          me.role === 'admin' ? null : { limit: QUOTA_BYTES, used: storeBytes(store) };
        sendJson(res, 200, { ...store, quota });
        return;
      }

      if (url === '/docs/sync' && method === 'POST') {
        const body = await readJsonBody<{ docs?: IStoredDoc[]; deleted?: Record<string, number> }>(req);
        if (!body) {
          sendJson(res, 400, { error: '请求格式不正确' });
          return;
        }

        const store = readStore(me.id);
        const incomingDocs = Array.isArray(body.docs) ? body.docs : [];
        const { docs: mergedDocs, changed } = intersect(incomingDocs, store);
        let changedFlag = changed;

        const deleted = { ...store.deleted };
        if (body.deleted && typeof body.deleted === 'object') {
          for (const [id, ts] of Object.entries(body.deleted)) {
            if (typeof ts !== 'number') continue;
            const idx = mergedDocs.findIndex((doc) => doc.id === id);
            if (idx >= 0 && mergedDocs[idx].updatedAt <= ts) {
              mergedDocs.splice(idx, 1);
              changedFlag = true;
            }
            if (!deleted[id] || ts > deleted[id]) deleted[id] = ts;
          }
        }

        // 普通账户受 1GB 配额限制；管理员不限
        if (me.role !== 'admin') {
          const usedBytes = mergedDocs.reduce((sum, doc) => sum + docBytes(doc), 0);
          if (usedBytes > QUOTA_BYTES) {
            sendJson(res, 413, {
              error: `空间已满：当前占用 ${formatBytes(usedBytes)}，已超出 1GB 配额，请先删除部分文档`,
              quota: { limit: QUOTA_BYTES, used: usedBytes },
            });
            return;
          }
        }

        const now = Date.now();
        for (const [id, ts] of Object.entries(deleted)) {
          if (now - ts > TOMBSTONE_TTL) delete deleted[id];
        }

        const next: IStoreShape = {
          rev: changedFlag ? store.rev + 1 : store.rev,
          docs: mergedDocs,
          deleted,
        };
        writeStore(me.id, next);
        sendJson(res, 200, next);
        return;
      }

      // ── 文档分享：生成 / 撤销 / 查询 ──
      const docShareMatch = url.match(/^\/docs\/([^/]+)\/share$/);
      if (docShareMatch) {
        const docId = decodeURIComponent(docShareMatch[1]);
        const store = readStore(me.id);
        const doc = store.docs.find((item) => item.id === docId);
        if (!doc) {
          sendJson(res, 404, { error: '文档不存在' });
          return;
        }
        const shares = loadShares();

        if (method === 'GET') {
          const share = shares.find((item) => item.userId === me.id && item.docId === docId);
          sendJson(res, 200, { shared: !!share, token: share?.token ?? null });
          return;
        }

        if (method === 'PUT') {
          let share = shares.find((item) => item.userId === me.id && item.docId === docId);
          if (!share) {
            const token = crypto.randomBytes(6).toString('base64url').replace(/[^A-Za-z0-9]/g, '').slice(0, 8);
            share = { token, userId: me.id, docId, createdAt: Date.now() };
            shares.push(share);
            saveShares(shares);
          }
          sendJson(res, 201, { token: share.token });
          return;
        }

        if (method === 'DELETE') {
          saveShares(shares.filter((item) => !(item.userId === me.id && item.docId === docId)));
          sendJson(res, 200, { ok: true });
          return;
        }
      }

      if (url === '/me/shares' && method === 'GET') {
        const shares = loadShares().filter((item) => item.userId === me.id);
        const store = readStore(me.id);
        const list = shares.map((item) => {
          const doc = store.docs.find((d) => d.id === item.docId);
          return {
            token: item.token,
            docId: item.docId,
            title: doc?.title ?? '（文档已删除）',
            createdAt: item.createdAt,
            missing: !doc,
          };
        });
        sendJson(res, 200, { shares: list });
        return;
      }

      // ── 管理员接口 ──
      if (url.startsWith('/admin')) {
        if (me.role !== 'admin') {
          sendJson(res, 403, { error: '需要管理员权限' });
          return;
        }

        if (url === '/admin/settings' && method === 'GET') {
          const settings = loadSettings();
          sendJson(res, 200, { passcode: settings.passcode, invites: settings.invites });
          return;
        }

        if (url === '/admin/settings/passcode' && method === 'PUT') {
          const body = await readJsonBody<{ passcode?: unknown }>(req);
          const next = typeof body?.passcode === 'string' ? body.passcode.trim() : '';
          if (next.length < 4 || next.length > 64) {
            sendJson(res, 400, { error: '口令需为 4–64 位' });
            return;
          }
          const settings = loadSettings();
          settings.passcode = next;
          saveSettings(settings);
          sendJson(res, 200, { ok: true });
          return;
        }

        if (url === '/admin/invites' && method === 'POST') {
          const body = await readJsonBody<{ count?: unknown }>(req);
          const rawCount = Number(body?.count ?? 1);
          const count = Number.isFinite(rawCount) ? Math.min(Math.max(Math.floor(rawCount), 1), 10) : 1;
          const settings = loadSettings();
          const codes: string[] = [];
          for (let i = 0; i < count; i += 1) {
            const code = crypto.randomBytes(5).toString('base64url').replace(/[^A-Za-z0-9]/g, '').slice(0, 8);
            settings.invites.unshift({ code, createdAt: Date.now(), usedBy: null, usedAt: null });
            codes.push(code);
          }
          saveSettings(settings);
          sendJson(res, 201, { codes });
          return;
        }

        const inviteMatch = url.match(/^\/admin\/invites\/([^/]+)$/);
        if (inviteMatch && method === 'DELETE') {
          const settings = loadSettings();
          const before = settings.invites.length;
          settings.invites = settings.invites.filter((item) => item.code !== inviteMatch[1]);
          if (settings.invites.length === before) {
            sendJson(res, 404, { error: '邀请码不存在' });
            return;
          }
          saveSettings(settings);
          sendJson(res, 200, { ok: true });
          return;
        }

        if (url === '/admin/users' && method === 'GET') {
          const users = loadUsers();
          sendJson(res, 200, {
            users: users.map((user) => ({ ...toPublicUser(user), ...summarize(user.id) })),
          });
          return;
        }

        const docsMatch = url.match(/^\/admin\/users\/([^/]+)\/docs$/);
        if (docsMatch && method === 'GET') {
          const target = loadUsers().find((user) => user.id === docsMatch[1]);
          if (!target) {
            sendJson(res, 404, { error: '账户不存在' });
            return;
          }
          sendJson(res, 200, { user: toPublicUser(target), store: readStore(target.id) });
          return;
        }

        const docMatch = url.match(/^\/admin\/users\/([^/]+)\/docs\/([^/]+)$/);
        if (docMatch && method === 'DELETE') {
          const target = loadUsers().find((user) => user.id === docMatch[1]);
          if (!target) {
            sendJson(res, 404, { error: '账户不存在' });
            return;
          }
          const store = readStore(target.id);
          const idx = store.docs.findIndex((doc) => doc.id === docMatch[2]);
          if (idx < 0) {
            sendJson(res, 404, { error: '文档不存在' });
            return;
          }
          // 写入墓碑，避免该设备下次同步时把这篇文档写回来
          const now = Date.now();
          store.docs.splice(idx, 1);
          store.deleted[docMatch[2]] = now;
          store.rev += 1;
          writeStore(target.id, store);
          sendJson(res, 200, { ok: true, store });
          return;
        }

        const userMatch = url.match(/^\/admin\/users\/([^/]+)$/);
        if (userMatch && method === 'DELETE') {
          const targetId = userMatch[1];
          if (targetId === me.id) {
            sendJson(res, 400, { error: '不能删除当前登录的管理员账户' });
            return;
          }
          const users = loadUsers();
          const target = users.find((user) => user.id === targetId);
          if (!target) {
            sendJson(res, 404, { error: '账户不存在' });
            return;
          }
          if (target.role === 'admin' && users.filter((user) => user.role === 'admin').length <= 1) {
            sendJson(res, 400, { error: '至少要保留一个管理员账户' });
            return;
          }
          saveUsers(users.filter((user) => user.id !== targetId));
          deleteUserData(targetId);
          sendJson(res, 200, { ok: true });
          return;
        }
      }

      sendJson(res, 404, { error: 'not found' });
    })().catch((err: unknown) => {
      sendJson(res, 500, { error: err instanceof Error ? err.message : 'server error' });
    });
  };
}
