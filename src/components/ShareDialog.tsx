import { useCallback, useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { toast } from 'sonner';
import { Link2, Share2, Trash2 } from 'lucide-react';
import type { IDoc } from '@/lib/editor-store';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { createShare, getShare, revokeShare, shareLink } from '@/lib/share-store';

interface IShareDialogProps {
  doc: IDoc | null;
  open: boolean;
  onClose: () => void;
}

export function ShareDialog({ doc, open, onClose }: IShareDialogProps) {
  const [loading, setLoading] = useState(false);
  const [shared, setShared] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    if (!doc) return;
    const res = await getShare(doc.id);
    if (res.ok && res.data) {
      setShared(res.data.shared);
      setToken(res.data.token);
    } else {
      toast.error(res.error ?? '读取分享状态失败');
    }
    setLoading(false);
  }, [doc]);

  useEffect(() => {
    if (!open || !doc) return;
    let alive = true;
    void (async () => {
      await refresh();
      if (!alive) return;
    })();
    return () => {
      alive = false;
    };
  }, [open, doc, refresh]);

  if (!doc) return null;

  const link = token ? shareLink(token) : '';

  const handleCreate = async () => {
    if (busy) return;
    setBusy(true);
    const res = await createShare(doc.id);
    setBusy(false);
    if (res.ok && res.data?.token) {
      setToken(res.data.token);
      setShared(true);
      toast.success('分享链接已生成');
    } else {
      toast.error(res.error ?? '生成分享链接失败');
    }
  };

  const handleRevoke = async () => {
    if (busy) return;
    setBusy(true);
    const res = await revokeShare(doc.id);
    setBusy(false);
    if (res.ok) {
      setShared(false);
      setToken(null);
      toast.success('分享已收回，原链接失效');
    } else {
      toast.error(res.error ?? '撤销分享失败');
    }
  };

  const handleCopy = async () => {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      toast.success('链接已复制');
    } catch {
      toast.error('复制失败，请手动选择复制');
    }
  };

  return (
    <Dialog open={open} onOpenChange={(value) => !value && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Share2 className="size-4 text-primary" />
            分享文档
          </DialogTitle>
          <DialogDescription>
            「{doc.title}」生成只读链接，拿到链接的人无需登录即可查看；可随时收回。
          </DialogDescription>
        </DialogHeader>

        {loading ? (
          <p className="py-6 text-center text-sm text-muted-foreground">正在读取分享状态…</p>
        ) : shared && token ? (
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <Input value={link} readOnly className="font-mono text-xs" />
              <Button variant="outline" size="sm" onClick={() => void handleCopy()}>
                复制
              </Button>
            </div>
            <div className="flex justify-center rounded-lg border border-border bg-white p-4">
              <QRCodeSVG value={link} size={168} level="M" includeMargin />
            </div>
            <p className="text-center text-xs text-muted-foreground">
              手机/平板扫码，或把链接发给同一网络下的人
            </p>
            <div className="flex justify-end gap-2">
              <Button
                variant="outline"
                size="sm"
                className="text-destructive hover:text-destructive"
                disabled={busy}
                onClick={() => void handleRevoke()}
              >
                <Trash2 className="size-3.5" />
                收回分享
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              当前文档还没有分享链接。生成后，链接指向这份文档的只读视图，后续修改会同步反映到链接页面。
            </p>
            <div className="flex justify-end gap-2">
              <Button onClick={() => void handleCreate()} disabled={busy}>
                <Link2 className="size-3.5" />
                {busy ? '生成中…' : '生成分享链接'}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
