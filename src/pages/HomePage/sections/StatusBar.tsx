import { format } from 'date-fns';
import { AlertTriangle, CheckCircle2, Cloud, HardDrive, Loader2 } from 'lucide-react';

interface IStatusBarProps {
  words: number;
  chars: number;
  line: number;
  col: number;
  savedAt: number | null;
  viewLabel: string;
  syncMode: 'checking' | 'shared' | 'local';
  syncPhase: 'idle' | 'saving' | 'error';
  syncedAt: number | null;
  quota?: { limit: number; used: number } | null;
}

function formatBytes(bytes: number): string {
  if (!bytes) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let size = bytes;
  let index = 0;
  while (size >= 1024 && index < units.length - 1) {
    size /= 1024;
    index += 1;
  }
  return `${size.toFixed(size >= 100 || index === 0 ? 0 : 1)} ${units[index]}`;
}

export default function StatusBar({
  words,
  chars,
  line,
  col,
  savedAt,
  viewLabel,
  syncMode,
  syncPhase,
  syncedAt,
  quota,
}: IStatusBarProps) {
  const storageLabel = savedAt ? `已自动保存 ${format(new Date(savedAt), 'HH:mm:ss')}` : '自动保存已开启';

  let syncLabel = '仅存本机';
  let syncIcon = <HardDrive className="size-3 text-muted-foreground" />;
  let syncTitle = '未连接服务，文档只保存在当前设备';

  if (syncMode === 'checking') {
    syncLabel = '检测同步…';
    syncIcon = <Loader2 className="size-3 animate-spin text-muted-foreground" />;
    syncTitle = '正在连接服务';
  } else if (syncMode === 'shared' && syncPhase === 'saving') {
    syncLabel = '同步中…';
    syncIcon = <Loader2 className="size-3 animate-spin text-primary" />;
    syncTitle = '正在把改动写入服务';
  } else if (syncMode === 'shared' && syncPhase === 'error') {
    syncLabel = '同步失败';
    syncIcon = <AlertTriangle className="size-3 text-destructive" />;
    syncTitle = '服务暂时不可达，改动已保存在本机，恢复后会自动补传';
  } else if (syncMode === 'shared') {
    syncLabel = syncedAt ? `已同步 ${format(new Date(syncedAt), 'HH:mm:ss')}` : '已同步';
    syncIcon = <Cloud className="size-3 text-success" />;
    syncTitle = '当前账户的文档已保存在服务上，登录同一账户的设备看到的是同一份';
  }

  return (
    <div className="flex h-8 shrink-0 items-center gap-4 border-t border-border bg-background px-4 text-[11px] tabular-nums text-muted-foreground">
      <span>{words} 字</span>
      <span className="hidden sm:inline">{chars} 字符</span>
      <span>
        行 {line}，列 {col}
      </span>
      <span className="ml-auto hidden sm:inline">{viewLabel}</span>
      <span className="flex items-center gap-1" title={syncTitle}>
        {syncIcon}
        {syncLabel}
      </span>
      {quota && (
        <span
          className={quota.used >= quota.limit ? 'text-destructive' : undefined}
          title={`已用 ${formatBytes(quota.used)} / 上限 ${formatBytes(quota.limit)}`}
        >
          占用 {formatBytes(quota.used)} / {formatBytes(quota.limit)}
        </span>
      )}
      <span className="flex items-center gap-1">
        <CheckCircle2 className="size-3 text-success" />
        {storageLabel}
      </span>
    </div>
  );
}
