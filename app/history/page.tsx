'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Trash2, RotateCcw, Download, Music, Box, FolderOpen, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useHistoryStore } from '@/stores/history-store';
import { useSettingsStore } from '@/stores/settings-store';
import { useGenerationStore } from '@/stores/generation-store';
import { MODES, getModeMeta } from '@/lib/modes';
import { toast } from '@/hooks/use-toast';
import { deleteGeneratedMedia, openComfyFolder, revealMedia } from '@/lib/media-fs-client';
import type { HistoryRecord } from '@/types/workflow';

export default function HistoryPage() {
  const records = useHistoryStore((s) => s.records);
  const removeRecords = useHistoryStore((s) => s.removeRecords);
  const setMode = useSettingsStore((s) => s.setMode);
  const router = useRouter();
  const [modeFilter, setModeFilter] = useState<string>('all');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [opening, setOpening] = useState<'output' | 'input' | null>(null);
  const selectAllRef = useRef<HTMLInputElement>(null);

  const filtered = useMemo(() => {
    let list = records;
    if (modeFilter !== 'all') list = list.filter((r) => r.mode === modeFilter);
    return [...list].sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  }, [records, modeFilter]);

  const allSelected = filtered.length > 0 && filtered.every((r) => selected.has(r.id));
  const someSelected = filtered.some((r) => selected.has(r.id));

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = someSelected && !allSelected;
    }
  }, [someSelected, allSelected]);

  const toggleAll = () => {
    setSelected((prev) => {
      const next = new Set(prev);
      filtered.forEach((r) => {
        if (allSelected) next.delete(r.id);
        else next.add(r.id);
      });
      return next;
    });
  };

  const toggle = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleReload = (id: string) => {
    const rec = records.find((r) => r.id === id);
    if (!rec) return;
    setMode(rec.mode);
    useGenerationStore.getState().setParams({ ...rec.params, mode: rec.mode });
    toast({ title: '已載入參數', description: `${getModeMeta(rec.mode).label} 模式參數已套用` });
    router.replace('/');
  };

  const handleDownload = (rec: HistoryRecord) => {
    const medias = rec.media;
    if (medias.length === 0) {
      toast({ variant: 'destructive', title: '無法下載', description: '此記錄沒有可下載的檔案' });
      return;
    }
    medias.forEach((m, i) => {
      setTimeout(() => {
        const a = document.createElement('a');
        a.href = m.url;
        a.download = m.filename;
        a.click();
      }, i * 300);
    });
    toast({ title: '開始下載', description: `共 ${medias.length} 個檔案` });
  };

  const handleOpenFolder = async (which: 'output' | 'input') => {
    setOpening(which);
    const result = await openComfyFolder(which);
    setOpening(null);
    if (!result.ok) {
      toast({ variant: 'destructive', title: '無法取得路徑', description: result.error });
      return;
    }
    toast({
      title: result.copied ? '已複製路徑' : '路徑如下（自動複製失敗，請手動複製）',
      description: result.path || '',
    });
  };

  const handleRevealRecord = async (rec: HistoryRecord) => {
    const media = rec.media?.[0];
    if (!media) {
      toast({ variant: 'destructive', title: '無法取得路徑', description: '此記錄沒有檔案' });
      return;
    }
    const result = await revealMedia(media);
    if (!result.ok) {
      toast({ variant: 'destructive', title: '無法取得路徑', description: result.error });
      return;
    }
    toast({
      title: result.copied ? '已複製路徑' : '路徑如下（自動複製失敗，請手動複製）',
      description: result.path || media.filename,
    });
  };

  const handleDelete = async () => {
    if (selected.size === 0) return;
    const count = selected.size;
    if (
      !window.confirm(
        `確定刪除選取的 ${count} 筆記錄？這會從歷史與畫廊移除，並刪除 Comfy 輸出資料夾內對應的生成檔案（不可復原）。`,
      )
    ) {
      return;
    }
    const records = useHistoryStore.getState().records.filter((r) => selected.has(r.id));
    const files = records.flatMap((r) => r.media || []).filter((m) => m.type === 'output');
    let failed = 0;
    for (const item of files) {
      const result = await deleteGeneratedMedia(item);
      if (!result.ok) failed += 1;
    }
    removeRecords(Array.from(selected));
    setSelected(new Set());
    toast({
      title: '已刪除',
      description: failed ? `已移除 ${count} 筆記錄，其中 ${failed} 個檔案無法從磁碟刪除` : `已移除 ${count} 筆記錄並刪除對應檔案`,
    });
  };

  return (
    <main className="mx-auto max-w-4xl p-6">
      <div className="mb-6 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" asChild>
            <Link href="/">
              <ArrowLeft className="h-4 w-4" />
            </Link>
          </Button>
          <h1 className="text-2xl font-semibold">歷史記錄</h1>
          <Badge variant="secondary">{filtered.length}</Badge>
        </div>
        <div className="flex items-center gap-2">
          <Select value={modeFilter} onValueChange={setModeFilter}>
            <SelectTrigger className="w-40">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">全部模式</SelectItem>
              {MODES.map((m) => (
                <SelectItem key={m.id} value={m.id}>
                  {m.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {selected.size > 0 && (
            <Badge variant="secondary">已選 {selected.size} 筆</Badge>
          )}
          <label className="flex items-center gap-1.5 text-sm text-muted-foreground">
            <input
              type="checkbox"
              ref={selectAllRef}
              checked={allSelected}
              onChange={toggleAll}
              disabled={filtered.length === 0}
              suppressHydrationWarning
              className="h-4 w-4"
            />
            全選
          </label>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void handleOpenFolder('output')}
            disabled={opening !== null}
          >
            {opening === 'output' ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <FolderOpen className="mr-1 h-4 w-4" />}
            複製生成圖像路徑
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void handleOpenFolder('input')}
            disabled={opening !== null}
          >
            {opening === 'input' ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <FolderOpen className="mr-1 h-4 w-4" />}
            複製上載圖像路徑
          </Button>
          <Button variant="destructive" size="sm" onClick={() => void handleDelete()} disabled={selected.size === 0}>
            <Trash2 className="mr-1 h-4 w-4" /> 刪除
          </Button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="py-24 text-center text-muted-foreground">
          <p>尚無歷史記錄</p>
          <p className="mt-1 text-sm">完成一次生成後，結果與參數會自動記錄在這裡</p>
        </div>
      ) : (
        <ul className="space-y-2">
          {filtered.map((rec) => (
            <li key={rec.id} className="flex items-center gap-3 rounded-lg border bg-card p-3">
              <input
                type="checkbox"
                checked={selected.has(rec.id)}
                onChange={() => toggle(rec.id)}
                suppressHydrationWarning
                className="h-4 w-4"
              />
              {rec.thumbnail && (rec.media[0]?.kind === 'image' || rec.media[0]?.kind === 'video') ? (
                rec.media[0]?.kind === 'video' ? (
                  <video
                    src={rec.thumbnail}
                    muted
                    preload="metadata"
                    className="h-12 w-12 rounded object-cover"
                  />
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={rec.thumbnail} alt="" className="h-12 w-12 rounded object-cover" />
                )
              ) : rec.media[0]?.kind === 'audio' ? (
                <div className="flex h-12 w-12 items-center justify-center rounded bg-secondary text-muted-foreground">
                  <Music className="h-5 w-5" />
                </div>
              ) : rec.media[0]?.kind === '3d' ? (
                <div className="flex h-12 w-12 items-center justify-center rounded bg-secondary text-muted-foreground">
                  <Box className="h-5 w-5" />
                </div>
              ) : (
                <div className="h-12 w-12 rounded bg-secondary" />
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">
                  {rec.prompt || getModeMeta(rec.mode).label}
                </p>
                <div className="mt-0.5 flex items-center gap-2 text-xs text-muted-foreground">
                  <Badge variant="secondary">{getModeMeta(rec.mode).label}</Badge>
                  <span>{new Date(rec.timestamp).toLocaleString('zh-Hant')}</span>
                  <span>{rec.media.length} 個檔案</span>
                </div>
              </div>
              <Button variant="ghost" size="sm" onClick={() => handleReload(rec.id)}>
                <RotateCcw className="mr-1 h-3.5 w-3.5" /> 載入參數
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => void handleRevealRecord(rec)}
                disabled={rec.media.length === 0}
                title="複製所在路徑"
              >
                <FolderOpen className="mr-1 h-3.5 w-3.5" /> 複製路徑
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => handleDownload(rec)}
                disabled={rec.media.length === 0}
                title="下載此次生成的所有檔案"
              >
                <Download className="mr-1 h-3.5 w-3.5" /> 下載
              </Button>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}