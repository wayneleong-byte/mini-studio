'use client';

import { useEffect, useRef, useState } from 'react';
import { X, ChevronLeft, ChevronRight, ZoomIn, ZoomOut, Download, FolderOpen, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { VideoPlayer } from '@/components/gallery/video-player';
import { GlbViewer } from '@/components/gallery/glb-viewer';
import { applyHistoryRecord } from '@/lib/apply-history';
import { downloadMediaItem } from '@/lib/download-media';
import { findHistoryForMedia } from '@/stores/history-store';
import { toast } from '@/hooks/use-toast';
import { IMAGE_MODEL_FAMILIES } from '@/lib/image-models';
import { VIDEO_MODEL_FAMILIES } from '@/lib/video-models';
import { getModeMeta } from '@/lib/modes';
import type { MediaItem, GenerationParams, Mode } from '@/types/workflow';

function modelLabel(params: GenerationParams, mode: Mode): string {
  if (mode === 'text2vid' || mode === 'img2vid') {
    const v = VIDEO_MODEL_FAMILIES.find((f) => f.id === params.videoModelId);
    const name = v?.label || params.videoModelId || getModeMeta(mode).label;
    return params.turboMode ? `${name}（Turbo）` : name;
  }
  if (params.imageModelId) {
    const f = IMAGE_MODEL_FAMILIES.find((x) => x.id === params.imageModelId);
    if (f) return f.label;
  }
  return getModeMeta(mode).label;
}

function seedLabel(seed: number): string {
  return Number.isFinite(seed) && seed >= 0 ? String(Math.floor(seed)) : '隨機';
}


interface ImageViewerProps {
  items: MediaItem[];
  index: number;
  onClose: () => void;
  onIndexChange: (index: number) => void;
  onReveal?: (item: MediaItem) => void;
  onDelete?: (item: MediaItem) => void;
}

export function ImageViewer({ items, index, onClose, onIndexChange, onReveal, onDelete }: ImageViewerProps) {
  const item = items[index];
  const record = item ? findHistoryForMedia(item) : undefined;
  const [scale, setScale] = useState(1);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(
    null
  );
  const dragMovedRef = useRef(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowLeft') onIndexChange(Math.max(0, index - 1));
      if (e.key === 'ArrowRight') onIndexChange(Math.min(items.length - 1, index + 1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [index, items.length, onClose, onIndexChange]);

  const applyRecord = () => {
    if (!record) {
      toast({ variant: 'destructive', title: '沒有可套用的生成紀錄' });
      return;
    }
    const result = applyHistoryRecord(record);
    toast({ title: '已套用到右側', description: result.summary });
  };

  if (!item) return null;

  const params = record?.params;
  const usedMode = params?.mode || record?.mode;
  const metaLine = params && usedMode
    ? [
        modelLabel(params, usedMode),
        `${params.width}×${params.height}`,
        `${params.steps} 步`,
        `CFG ${params.cfg}`,
        `種子 ${seedLabel(params.seed)}`,
      ].join(' · ')
    : '沒有這張圖的生成紀錄';

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black/90" onClick={onClose}>
      <div className="flex items-center justify-between p-3 text-white">
        <div className="min-w-0 flex-1 pr-3">
          <div className="flex items-center gap-2">
            <p className="max-w-[40vw] truncate font-mono text-sm">{item.filename}</p>
            <span className="text-xs text-white/50">{index + 1} / {items.length}</span>
          </div>
          <p className="mt-0.5 max-w-[58vw] truncate text-xs text-white/80" title={metaLine}>
            {metaLine}
          </p>
          {params?.prompt ? (
            <p className="mt-0.5 max-w-[58vw] truncate text-[11px] text-white/55" title={params.prompt}>
              提示詞：{params.prompt}
            </p>
          ) : null}
          {record ? (
            <button
              type="button"
              className="mt-0.5 max-w-[58vw] text-left text-[11px] text-amber-200/90 hover:text-amber-100"
              onClick={(e) => {
                e.stopPropagation();
                applyRecord();
              }}
            >
              再點一次這張作品，或按這裡／「套用提示詞與設定」，即可把提示詞、尺寸、種子與模型填到右側。提示詞通常可還原；若模型無法還原，畫面會說明原因。
            </button>
          ) : (
            <p className="mt-0.5 max-w-[58vw] text-[11px] text-white/45">此作品沒有對應的生成紀錄，無法套用設定。</p>
          )}
        </div>
        <div className="flex items-center gap-1">
          {item.kind === 'image' && (
            <>
              <Button
                variant="ghost"
                size="icon"
                className="text-white"
                onClick={(e) => {
                  e.stopPropagation();
                  setScale((s) => Math.min(4, s * 1.25));
                }}
              >
                <ZoomIn className="h-4 w-4" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="text-white"
                onClick={(e) => {
                  e.stopPropagation();
                  setScale((s) => Math.max(0.5, s / 1.25));
                }}
              >
                <ZoomOut className="h-4 w-4" />
              </Button>
            </>
          )}
          {onReveal && (
            <Button
              variant="ghost"
              size="icon"
              className="text-white"
              title="複製所在路徑"
              onClick={(e) => {
                e.stopPropagation();
                onReveal(item);
              }}
            >
              <FolderOpen className="h-4 w-4" />
            </Button>
          )}
          {onDelete && (
            <Button
              variant="ghost"
              size="icon"
              className="text-white"
              title="刪除作品"
              onClick={(e) => {
                e.stopPropagation();
                onDelete(item);
              }}
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          )}
          {record && (
            <Button
              variant="ghost"
              className="h-8 px-2 text-xs text-white"
              title="套用提示詞與設定到右側面板"
              onClick={(e) => {
                e.stopPropagation();
                applyRecord();
              }}
            >
              套用提示詞與設定
            </Button>
          )}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              void downloadMediaItem(item).catch((err: unknown) => {
                toast({
                  variant: 'destructive',
                  title: '無法下載',
                  description: err instanceof Error ? err.message : '檔名可能含有特殊字元，請再試一次',
                });
              });
            }}
            className="rounded-md p-2 hover:bg-white/10"
            title="下載"
          >
            <Download className="h-4 w-4" />
          </button>
          <Button variant="ghost" size="icon" className="text-white" onClick={onClose}>
            <X className="h-4 w-4" />
          </Button>
        </div>
      </div>

      <div
        className="relative flex flex-1 items-center justify-center overflow-hidden"
        onMouseDown={(e) => {
          dragRef.current = { startX: e.clientX, startY: e.clientY, origX: pos.x, origY: pos.y };
          dragMovedRef.current = false;
        }}
        onMouseMove={(e) => {
          if (dragRef.current) {
            if (
              Math.abs(e.clientX - dragRef.current.startX) > 3 ||
              Math.abs(e.clientY - dragRef.current.startY) > 3
            ) {
              dragMovedRef.current = true;
            }
            setPos({
              x: dragRef.current.origX + (e.clientX - dragRef.current.startX),
              y: dragRef.current.origY + (e.clientY - dragRef.current.startY),
            });
          }
        }}
        onMouseUp={() => (dragRef.current = null)}
        onMouseLeave={() => (dragRef.current = null)}
        onClick={(e) => {
          // suppress the click that ends an image drag-pan, otherwise close
          if (dragMovedRef.current) {
            dragMovedRef.current = false;
            e.stopPropagation();
            return;
          }
          // clicking the empty area around the media closes the viewer
        }}
      >
        {item.kind === 'image' ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={item.url}
            alt={item.filename}
            draggable={false}
            onClick={(e) => e.stopPropagation()}
            style={{
              transform: `translate(${pos.x}px, ${pos.y}px) scale(${scale})`,
              transition: dragRef.current ? 'none' : 'transform 0.15s',
            }}
            className="max-h-full max-w-full select-none"
          />
        ) : item.kind === 'video' ? (
          <div
            className="flex max-h-full max-w-full flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {/* 以影片原生尺寸顯示，僅受檢視器可用空間限制（扣掉頂欄/底欄/控制列），
                不再以 max-w-2xl 壓縮，否則放大後的影片無法以原尺寸檢視 */}
            <VideoPlayer
              item={item}
              videoClassName="max-h-[calc(100vh-13rem)] max-w-full object-contain"
            />
          </div>
        ) : item.kind === 'audio' ? (
          <div className="w-3/4 max-w-2xl" onClick={(e) => e.stopPropagation()}>
            <audio src={item.url} controls autoPlay className="w-full" />
            <p className="mt-3 text-center text-xs text-white/60">{item.filename}</p>
          </div>
        ) : (
          <div className="h-[70vh] w-3/4 max-w-4xl" onClick={(e) => e.stopPropagation()}>
            <GlbViewer url={item.url} alt={item.filename} className="h-full w-full" />
            <p className="mt-2 text-center text-xs text-white/60">
              拖曳旋轉・滾輪縮放（GLB 模型）
            </p>
          </div>
        )}
      </div>

      {items.length > 1 && (
        <div className="flex justify-between p-3" onClick={(e) => e.stopPropagation()}>
          <Button
            variant="ghost"
            className="text-white"
            onClick={() => onIndexChange(Math.max(0, index - 1))}
          >
            <ChevronLeft className="mr-1 h-4 w-4" /> 上一個
          </Button>
          <Button
            variant="ghost"
            className="text-white"
            onClick={() => onIndexChange(Math.min(items.length - 1, index + 1))}
          >
            下一個 <ChevronRight className="ml-1 h-4 w-4" />
          </Button>
        </div>
      )}
    </div>
  );
}