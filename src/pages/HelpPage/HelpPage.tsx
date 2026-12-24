import { useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  BookOpen,
  CircleHelp,
  Download,
  ExternalLink,
  Code2,
  LifeBuoy,
  MessageSquarePlus,
  MessagesSquare,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';

const AUTHOR_URL = 'https://github.com/hwwclc';
const REPO_URL = 'https://github.com/hwwclc/markdown-editor';
const ISSUES_URL = `${REPO_URL}/issues`;
const NEW_ISSUE_URL = `${REPO_URL}/issues/new`;
const WIKI_URL = `${REPO_URL}/wiki`;
const RELEASES_URL = `${REPO_URL}/releases/latest`;
const APP_VERSION = '0.1.1';

const isDesktopShell = !/^http/i.test(window.location.protocol);

const FAQS: { q: string; a: ReactNode }[] = [
  {
    q: '墨笺是什么？需要联网吗？',
    a: (
      <>
        墨笺是一个本地优先的 Markdown 写作工具：左边写、右边预览，文档默认存在本机。同一台电脑或同一 Wi-Fi
        下的手机、平板可以连上本机服务共用文档；不连服务时也能用「本机模式」离线写作。
      </>
    ),
  },
  {
    q: '第一次启动，管理员密码和注册口令在哪里？',
    a: (
      <>
        安装版首次启动会在安装目录的 <code>data\</code> 里生成 <code>管理员初始密码.txt</code> 与{' '}
        <code>注册口令.txt</code>。用管理员账号登录后，请立刻修改密码，并把这两个文件删掉。注册口令可在「账户管理」里随时更换。
      </>
    ),
  },
  {
    q: '为什么注册要口令 / 邀请码？',
    a: <>注册默认关闭，只有拿到管理员设置的注册口令，或管理员生成的一次性邀请码，才能创建账户。这样公开到局域网或公网时不会被陌生人注册。</>,
  },
  {
    q: '每个账户有多大的空间？超了会怎样？',
    a: (
      <>
        普通账户上限 1 GiB（按标题加正文的 UTF-8 字节数计算），管理员不限。接近上限时状态栏会提示；超出后新的保存会被拒绝，删掉一些文档或清空回收站即可恢复。
      </>
    ),
  },
  {
    q: '文档存在哪里？换电脑怎么带走？',
    a: (
      <>
        服务端数据在安装目录旁的 <code>data\</code>（JSON 文件），浏览器/桌面版还会在本机留一份缓存。换机器时复制整个{' '}
        <code>data\</code> 目录即可；单篇文档也可以直接「导出 Markdown / HTML」。
      </>
    ),
  },
  {
    q: '卸载会不会把文档一起删掉？',
    a: (
      <>
        会。安装目录里的 <code>data\</code> 会随卸载一起删除。项目提供了独立卸载工具（Releases 里的{' '}
        <code>Mojian-Uninstaller</code>），卸载前会自动把 <code>data\</code> 备份到桌面；也可以手动先复制一份。
      </>
    ),
  },
  {
    q: '分享出去的链接谁能看？能收回吗？',
    a: <>拿到链接的人无需登录即可只读查看，链接附二维码，手机扫码直接打开。同一篇文档复用同一个链接，随时可以在分享面板里收回，收回后原链接立即失效。</>,
  },
  {
    q: '手机 / 平板打不开，或者一直转圈？',
    a: (
      <>
        确认手机和电脑在同一个 Wi-Fi，并用电脑的局域网 IP 加端口访问（例如 <code>http://192.168.1.10:2012</code>），
        而不是 <code>127.0.0.1</code>；再检查 Windows 防火墙是否放行了该端口。
      </>
    ),
  },
  {
    q: '桌面版提示「未知发布者」或被杀毒软件拦截？',
    a: <>安装包没有做代码签名，Windows SmartScreen 会提示未知发布者，选「更多信息 → 仍要运行」即可；个别杀毒软件会拦截未签名程序，把它加入信任列表。</>,
  },
  {
    q: '许可证是什么？可以商用吗？',
    a: (
      <>
        项目采用 MIT 许可证，可以自由使用、修改、商用和再分发，只要在副本里保留版权声明与许可声明；作者不承担担保责任。版权行是{' '}
        <code>Copyright (c) 2026 hwwclc</code>。
      </>
    ),
  },
];

function buildIssueUrl(title: string, detail: string, withEnv: boolean): string {
  const lines = [detail.trim() || '（在这里描述你遇到的问题）'];
  if (withEnv) {
    lines.push(
      '',
      '---',
      '**运行环境**',
      `- 版本：${APP_VERSION}`,
      `- 运行方式：${isDesktopShell ? '桌面版' : '浏览器'}`,
      `- 页面：${window.location.href}`,
      `- 浏览器：${navigator.userAgent}`,
    );
  }
  const params = new URLSearchParams({ title: title.trim(), body: lines.join('\n') });
  return `${NEW_ISSUE_URL}?${params.toString()}`;
}

export default function HelpPage() {
  const [title, setTitle] = useState('');
  const [detail, setDetail] = useState('');
  const [withEnv, setWithEnv] = useState(true);

  const issueUrl = useMemo(() => buildIssueUrl(title, detail, withEnv), [title, detail, withEnv]);
  const canSubmit = title.trim().length > 0;

  const links = [
    { title: '作者的 GitHub 主页', desc: '@hwwclc，项目与其它作品的入口', href: AUTHOR_URL, icon: Code2 },
    { title: '问题反馈', desc: '在 GitHub Issues 里提问、报 bug', href: ISSUES_URL, icon: MessagesSquare },
    { title: '使用文档（Wiki）', desc: '部署、账户、分享、局域网、构建说明', href: WIKI_URL, icon: BookOpen },
    { title: '下载与更新', desc: '安装版、便携版、卸载工具', href: RELEASES_URL, icon: Download },
  ];

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="sticky top-0 z-10 flex h-14 items-center gap-3 border-b border-border bg-background/95 px-4 backdrop-blur">
        <Button asChild variant="ghost" size="sm" className="gap-1.5 text-muted-foreground">
          <Link to="/">
            <ArrowLeft className="size-4" />
            返回编辑器
          </Link>
        </Button>
        <div className="h-5 w-px bg-border" />
        <div className="flex items-center gap-2">
          <CircleHelp className="size-4 text-muted-foreground" />
          <span className="text-sm font-medium">帮助与反馈</span>
        </div>
        <div className="flex-1" />
        <Button asChild variant="outline" size="sm" className="gap-1.5">
          <a href={AUTHOR_URL} target="_blank" rel="noreferrer">
            <Code2 className="size-3.5" />
            <span className="hidden sm:inline">hwwclc</span>
          </a>
        </Button>
      </header>

      <main className="mx-auto w-full max-w-3xl space-y-8 px-4 py-8">
        <section className="space-y-2">
          <h1 className="font-serif text-2xl font-semibold tracking-wide">帮助与反馈</h1>
          <p className="text-sm text-muted-foreground">
            先看看下面的常见问题；没解决的，到 GitHub Issues 提一个，作者会收到通知。
          </p>
        </section>

        <section className="grid gap-3 sm:grid-cols-2">
          {links.map((item) => (
            <a
              key={item.href}
              href={item.href}
              target="_blank"
              rel="noreferrer"
              className="group flex items-start gap-3 rounded-lg border border-border bg-card p-4 transition-colors hover:border-primary/40 hover:bg-accent/40"
            >
              <item.icon className="mt-0.5 size-4 shrink-0 text-muted-foreground group-hover:text-primary" />
              <span className="min-w-0">
                <span className="flex items-center gap-1 text-sm font-medium">
                  {item.title}
                  <ExternalLink className="size-3 text-muted-foreground" />
                </span>
                <span className="mt-0.5 block text-xs text-muted-foreground">{item.desc}</span>
              </span>
            </a>
          ))}
        </section>

        <section className="space-y-3">
          <h2 className="flex items-center gap-2 text-base font-semibold">
            <LifeBuoy className="size-4 text-muted-foreground" />
            常见问题与解答
          </h2>
          <Card>
            <CardContent className="px-4 py-1">
              <Accordion type="single" collapsible className="w-full">
                {FAQS.map((item, index) => (
                  <AccordionItem key={item.q} value={`faq-${index}`}>
                    <AccordionTrigger className="text-[13.5px]">{item.q}</AccordionTrigger>
                    <AccordionContent className="text-[13px] leading-relaxed text-muted-foreground">
                      {item.a}
                    </AccordionContent>
                  </AccordionItem>
                ))}
              </Accordion>
            </CardContent>
          </Card>
        </section>

        <section className="space-y-3">
          <h2 className="flex items-center gap-2 text-base font-semibold">
            <MessageSquarePlus className="size-4 text-muted-foreground" />
            问题反馈
          </h2>
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm">在 GitHub 上提交问题</CardTitle>
              <CardDescription className="text-xs">
                填好标题和描述，点下面的按钮会在 GitHub 上打开一个已填好的新 Issue，登录后确认提交即可。没有 GitHub
                账号也可以直接去 Issues 页浏览别人的问题。
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="help-issue-title">标题</Label>
                <Input
                  id="help-issue-title"
                  value={title}
                  maxLength={120}
                  placeholder="一句话说明问题，例如：手机连局域网后打不开登录页"
                  onChange={(event) => setTitle(event.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="help-issue-detail">详细描述</Label>
                <Textarea
                  id="help-issue-detail"
                  value={detail}
                  rows={6}
                  placeholder="复现步骤、期望结果、实际结果；如果有报错信息，一并贴上。"
                  onChange={(event) => setDetail(event.target.value)}
                />
              </div>
              <label className="flex items-start gap-2 text-xs text-muted-foreground">
                <input
                  type="checkbox"
                  className="mt-0.5 size-3.5 accent-primary"
                  checked={withEnv}
                  onChange={(event) => setWithEnv(event.target.checked)}
                />
                自动附上版本、运行方式与浏览器信息（不包含你的文档内容）
              </label>
              <div className="flex flex-wrap gap-2">
                <Button asChild size="sm" className={`gap-1.5${canSubmit ? '' : ' pointer-events-none opacity-50'}`}>
                  <a
                    href={canSubmit ? issueUrl : undefined}
                    target="_blank"
                    rel="noreferrer"
                    aria-disabled={!canSubmit}
                    onClick={(event) => {
                      if (!canSubmit) event.preventDefault();
                    }}
                  >
                    <Code2 className="size-3.5" />
                    在 GitHub 提交
                  </a>
                </Button>
                <Button asChild size="sm" variant="outline" className="gap-1.5">
                  <a href={ISSUES_URL} target="_blank" rel="noreferrer">
                    <MessagesSquare className="size-3.5" />
                    查看已有问题
                  </a>
                </Button>
              </div>
              {!canSubmit && <p className="text-[11px] text-muted-foreground">先填一个标题，按钮才会生效。</p>}
            </CardContent>
          </Card>
        </section>

        <footer className="border-t border-border pt-6 text-xs text-muted-foreground">
          <p>
            墨笺 Markdown 编辑器 · v{APP_VERSION} · MIT 许可证 · 作者{' '}
            <a className="underline underline-offset-4 hover:text-foreground" href={AUTHOR_URL} target="_blank" rel="noreferrer">
              hwwclc
            </a>
          </p>
          <p className="mt-1">
            仓库{' '}
            <a className="underline underline-offset-4 hover:text-foreground" href={REPO_URL} target="_blank" rel="noreferrer">
              github.com/hwwclc/markdown-editor
            </a>
            {' · '}
            <Link className="underline underline-offset-4 hover:text-foreground" to="/">
              回到编辑器
            </Link>
          </p>
        </footer>
      </main>
    </div>
  );
}
