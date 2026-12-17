'use client';

import { useState } from 'react';
import { FolderOpen, Images, Loader2 } from 'lucide-react';
import { MediaCard } from '@/components/gallery/media-card';
import { ImageViewer } from '@/components/gallery/image-viewer';
import { GeneratingCard } from '@/components/gallery/generating-card';
import { Button } from '@/components/ui/button';
import { useGalleryStore } from '@/stores/gallery-store';
import { useHistoryStore } from '@/stores/history-store';
import { useQueueStore } from '@/stores/queue-store';
import { useSettingsStore } from '@/stores/settings-store';
import { toast } from '@/hooks/use-toast';
import { applyHistoryRecord } from '@/lib/apply-history';
import { findHistoryForMedia } from '@/stores/history-store';
import { deleteGeneratedMedia, openComfyFolder, revealMedia } from '@/lib/media-fs-client';
import type { MediaItem } from '@/types/workflow';

interface OutputGalleryProps {
  onUpscale: (item: MediaItem) => void;
  onCancelTask?: (taskId: string) => void;
}

export function OutputGallery({ onUpscale, onCancelTask }: OutputGalleryProps) {
  const items = useGalleryStore((s) => s.items);
  const queueTasks = useQueueStore((s) => s.tasks);
  const columns = useSettingsStore((s) => s.galleryColumns);
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const [lastOpenedUrl, setLastOpenedUrl] = useState<string | null>(null);
  const [opening, setOpening] = useState<'output' | 'input' | null>(null);

  const hasActiveTasks = queueTasks.some(
    (t) => t.status === 'pending' || t.status === 'queued' || t.status === 'running'
  );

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

  const handleReveal = async (item: MediaItem) => {
    const result = await revealMedia(item);
    if (!result.ok) {
      toast({ variant: 'destructive', title: '無法取得路徑', description: result.error });
      return;
    }
    toast({
      title: result.copied ? '已複製路徑' : '路徑如下（自動複製失敗，請手動複製）',
      description: result.path || item.filename,
    });
  };

  const handleDelete = async (item: MediaItem) => {
    const disk = item.type === 'output';
    const msg = disk
      ? `確定刪除「${item.filename}」？這會從畫廊移除，並刪除 Comfy 輸出資料夾內的檔案（不可復原）。`
      : `確定從畫廊移除「${item.filename}」？此項目不是生成輸出，不會刪除磁碟檔案。`;
    if (!window.confirm(msg)) return;

    if (disk) {
      const result = await deleteGeneratedMedia(item);
      if (!result.ok) {
        toast({ variant: 'destructive', title: '刪除失敗', description: result.error });
        return;
      }
    }

    useGalleryStore.getState().removeItem(item.url);
    const hist = useHistoryStore.getState();
    const nextRecords = hist.records
      .map((r) => {
        const media = (r.media || []).filter((m) => m.url !== item.url);
        if (media.length === (r.media || []).length) return r;
        return { ...r, media, thumbnail: media[0]?.url || '' };
      })
      .filter((r) => (r.media || []).length > 0);
    useHistoryStore.setState({ records: nextRecords });
    if (viewerIndex !== null) {
      const remaining = useGalleryStore.getState().items;
      if (remaining.length === 0) setViewerIndex(null);
      else setViewerIndex(Math.min(viewerIndex, remaining.length - 1));
    }
    toast({ title: '已刪除', description: item.filename });
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2">
        <div>
          <p className="text-sm font-medium">生成作品</p>
          <p className="text-[11px] text-muted-foreground">點一下可查看提示詞與設定；再點一次（或在檢視器按「套用提示詞與設定」）即可套用到右側。</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => void handleOpenFolder('output')}
            disabled={opening !== null}
          >
            {opening === 'output' ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <FolderOpen className="mr-1 h-3.5 w-3.5" />}
            複製生成圖像路徑
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void handleOpenFolder('input')}
            disabled={opening !== null}
          >
            {opening === 'input' ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <FolderOpen className="mr-1 h-3.5 w-3.5" />}
            複製上載圖像路徑
          </Button>
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        <div className="space-y-4">
          {hasActiveTasks && <GeneratingCard preview={null} onCancelTask={onCancelTask} />}

          {items.length === 0 && !hasActiveTasks ? (
            <div className="flex flex-col items-center justify-center gap-3 py-24 text-center">
              <Images className="h-12 w-12 text-muted-foreground/40" />
              <div>
                <p className="font-medium">尚無生成結果</p>
                <p className="mt-1 text-sm text-muted-foreground">在右側輸入提示詞開始你的創作</p>
              </div>
            </div>
          ) : (
            <div
              className="grid gap-3"
              style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
            >
              {items.map((item) => (
                <MediaCard
                  key={item.url}
                  item={item}
                  onOpen={(m) => {
                    const idx = items.findIndex((x) => x.url === m.url);
                    const isSecondClick = lastOpenedUrl === m.url;
                    setLastOpenedUrl(m.url);
                    setViewerIndex(idx);
                    if (!isSecondClick) return;
                    const rec = findHistoryForMedia(m);
                    if (!rec) {
                      toast({ variant: 'destructive', title: '沒有可套用的生成紀錄' });
                      return;
                    }
                    const result = applyHistoryRecord(rec);
                    toast({ title: '已套用到右側', description: result.summary });
                  }}
                  onUpscale={onUpscale}
                  onReveal={(m) => void handleReveal(m)}
                  onDelete={(m) => void handleDelete(m)}
                />
              ))}
            </div>
          )}
        </div>
      </div>

      {viewerIndex !== null && (
        <ImageViewer
          items={items}
          index={viewerIndex}
          onClose={() => setViewerIndex(null)}
          onIndexChange={setViewerIndex}
          onReveal={(m) => void handleReveal(m)}
          onDelete={(m) => void handleDelete(m)}
        />
      )}
    </div>
  );
}
