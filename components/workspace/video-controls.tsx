'use client';

import { useEffect } from 'react';
import { Dices } from 'lucide-react';
import { Slider } from '@/components/ui/slider';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { useGenerationStore } from '@/stores/generation-store';
import {
  DEFAULT_VIDEO_RESOLUTION,
  VIDEO_ASPECT_RATIOS,
VIDEO_RESOLUTION_PRESETS,
  findVideoAspectRatio,
  findVideoMegapixels,
  isLtxVideoModel,
  resolveAspectCounterpart,
  resolveVideoResolution,
  snapVideoDimension,
  type VideoAspectRatio,
  type VideoModelId,
} from '@/lib/video-models';
import { useModelAvailability } from '@/hooks/use-model-availability';
import {
  evaluateReadiness,
  formatMissing,
  getCachedModelIndex,
  requiredFilesFor,
} from '@/lib/model-availability';

export function VideoControls({ showTurbo = true }: { showTurbo?: boolean }) {
  const params = useGenerationStore((s) => s.params);
  const updateParams = useGenerationStore((s) => s.updateParams);
  const { loaded } = useModelAvailability();
  const isFastH3 = params.videoModelId === 'fastvideo-fasth3';
  const isLtx = isLtxVideoModel(params.videoModelId);
  const isSulphur3 = params.videoModelId === 'sulphur-3';
  const modelIndex = loaded ? getCachedModelIndex() : null;
  const videoReady = (
    videoModelId: VideoModelId,
    turboMode: boolean,
    lastFrameName?: string,
    sulphurTameLora?: boolean,
  ) => {
    if (!modelIndex) return { ready: true, missing: [] as string[] };
    return evaluateReadiness(
      modelIndex,
      requiredFilesFor(params.mode === 'img2vid' ? 'img2vid' : 'text2vid', {
        videoModelId,
        turboMode,
        lastFrameName,
        sulphurTameLora,
      }),
    );
  };
  const optionLabel = (id: VideoModelId, turbo: boolean, label: string) => {
    const r = videoReady(id, turbo, params.lastFrameName);
    return r.ready ? label : `${label}（權重未齊）`;
  };
  const currentVideo = videoReady(
    (params.videoModelId as VideoModelId) || 'minimax-h3',
    !!params.turboMode && !isFastH3 && !isLtx && !isSulphur3,
    params.lastFrameName,
    !!params.sulphurTameLora && !params.turboMode,
  );
  const currentVideoMissing = currentVideo.ready ? '' : formatMissing(currentVideo.missing);
  const aspectRatio = findVideoAspectRatio(params.width, params.height, params.videoAspectRatio);
  const megapixels = findVideoMegapixels(params.width, params.height, aspectRatio);
  const isCustomResolution = megapixels === undefined;

  // 首次進入影片模式且仍為通用預設（1024×1024）時，套用較快的影片預設解析度
  useEffect(() => {
    const { width, height } = useGenerationStore.getState().params;
    if (width === 1024 && height === 1024) {
      updateParams({
        width: DEFAULT_VIDEO_RESOLUTION.width,
        height: DEFAULT_VIDEO_RESOLUTION.height,
        videoAspectRatio: '16:9',
      });
    }
  }, [updateParams]);

  const applyResolution = (ratio: VideoAspectRatio, mp: number) => {
    const { width, height } = resolveVideoResolution(ratio, mp);
    updateParams({ width, height, videoAspectRatio: ratio.label });
  };

  const onAspectRatioChange = (ratio: VideoAspectRatio) => {
    // 沿用目前 MP；若為自訂則回到預設 MP
    applyResolution(ratio, megapixels ?? DEFAULT_VIDEO_RESOLUTION.megapixels);
  };

  const onMegapixelsChange = (value: string) => {
    if (value === 'custom') return;
    applyResolution(aspectRatio, Number(value));
  };

  // 自訂寬高：改一邊時另一邊依所選比例自動調整，並對齊 32 的倍數
  const onDimensionChange = (key: 'width' | 'height', raw: string) => {
    const value = Number(raw);
    const counterpartKey = key === 'width' ? 'height' : 'width';
    updateParams({
      [key]: value,
      [counterpartKey]: resolveAspectCounterpart(aspectRatio, key, value),
    });
  };

  const onDimensionBlur = (key: 'width' | 'height', raw: string) => {
    const snapped = snapVideoDimension(Number(raw));
    const counterpartKey = key === 'width' ? 'height' : 'width';
    updateParams({
      [key]: snapped,
      [counterpartKey]: resolveAspectCounterpart(aspectRatio, key, snapped),
    });
  };

  const onModelChange = (v: string) => {
    const reset = {
      unetName: undefined,
      clipName: undefined,
      vaeName: undefined,
      audioVaeName: undefined,
      loraName: undefined,
      sulphurTameLora: false,
    };
    if (v === 'fasth3') {
      updateParams({ ...reset, videoModelId: 'fastvideo-fasth3', turboMode: false });
    } else if (v === 'ltx-2.3' || v === 'ltx-2.5' || v === 'sulphur-3') {
      updateParams({ ...reset, videoModelId: v, turboMode: false });
    } else {
      updateParams({
        ...reset,
        videoModelId: 'minimax-h3',
        turboMode: v === 'turbo',
        sulphurTameLora: false,
      });
    }
  };

  const selectValue = isLtx
    ? params.videoModelId
    : isFastH3
      ? 'fasth3'
      : isSulphur3
        ? 'sulphur-3'
        : params.turboMode
          ? 'turbo'
          : 'standard';

  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <Label>解析度</Label>
        <div className="flex flex-wrap gap-1">
          {VIDEO_ASPECT_RATIOS.map((r) => (
            <button
              key={r.label}
              onClick={() => onAspectRatioChange(r)}
              className={cn(
                'rounded-md border px-2 py-1 text-xs',
                r.label === aspectRatio.label
                  ? 'border-primary bg-primary/10 text-foreground'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {r.label}
            </button>
          ))}
        </div>
        <Select
          value={isCustomResolution ? 'custom' : String(megapixels)}
          onValueChange={onMegapixelsChange}
        >
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {VIDEO_RESOLUTION_PRESETS.map((p) => {
              const { width, height } = resolveVideoResolution(aspectRatio, p.megapixels);
              return (
                <SelectItem key={p.label} value={String(p.megapixels)}>
                  {p.label}（{width}×{height}）
                </SelectItem>
              );
            })}
            <SelectItem value="custom">自訂</SelectItem>
          </SelectContent>
        </Select>
        <div className="flex items-center gap-2">
          <Input
            type="number"
            value={params.width}
            onChange={(e) => onDimensionChange('width', e.target.value)}
            onBlur={(e) => onDimensionBlur('width', e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur();
            }}
          />
          <span className="text-muted-foreground">×</span>
          <Input
            type="number"
            value={params.height}
            onChange={(e) => onDimensionChange('height', e.target.value)}
            onBlur={(e) => onDimensionBlur('height', e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur();
            }}
          />
        </div>
        <p className="text-xs text-muted-foreground">
          自訂寬高會依所選比例連動，並自動對齊 32 的倍數。
        </p>
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <Label>時長（秒）</Label>
          <span className="font-mono text-xs text-muted-foreground">{params.duration ?? 5}</span>
        </div>
        <Slider
          min={2}
          max={30}
          step={1}
          value={[params.duration || 5]}
          onValueChange={([v]) => updateParams({ duration: v })}
        />
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <Label>FPS</Label>
          <span className="font-mono text-xs text-muted-foreground">{params.fps ?? 24}</span>
        </div>
        <Slider
          min={8}
          max={30}
          step={1}
          value={[params.fps || 24]}
          onValueChange={([v]) => updateParams({ fps: v })}
        />
      </div>

      <div className="space-y-1.5">
        <Label>影片模型</Label>
        <Select value={selectValue} onValueChange={onModelChange}>
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="standard">{optionLabel('minimax-h3', false, 'MiniMax H3（標準）')}</SelectItem>
            <SelectItem value="turbo">{optionLabel('minimax-h3', true, 'MiniMax H3（Turbo）')}</SelectItem>
            <SelectItem value="sulphur-3">{optionLabel('sulphur-3', false, 'Sulphur-3（w4a8）')}</SelectItem>
            <SelectItem value="fasth3">{optionLabel('fastvideo-fasth3', false, 'FastVideo FastH3（8 步）')}</SelectItem>
            <SelectItem value="ltx-2.3">{optionLabel('ltx-2.3', false, 'LTX 2.3')}</SelectItem>
            <SelectItem value="ltx-2.5">{optionLabel('ltx-2.5', false, 'LTX 2.5')}</SelectItem>
          </SelectContent>
        </Select>
        {currentVideoMissing && (
          <p className="text-xs text-destructive">權重未齊，無法生成：{currentVideoMissing}</p>
        )}
        {isSulphur3 && (
          <p className="text-xs text-muted-foreground">
            Sulphur-3 使用 s3_w4a8 權重，其餘沿用 MiniMax H3 的 clip／VAE／audio VAE。
          </p>
        )}
        {isFastH3 && (
          <p className="text-xs text-muted-foreground">
            FastH3 為 8 步蒸餾模型，使用 VSA 稀疏注意力；需 ComfyUI 支援相關節點。
          </p>
        )}
        {isLtx && (
          <p className="text-xs text-muted-foreground">
            使用本機官方 Comfy 藍圖。圖生影片若同時提供尾幀，會自動改走首尾幀（FLF2V）工作流。
            {params.videoModelId === 'ltx-2.5' ? ' Prompt enhancer（gemma4_e2b）可選，缺檔不會擋住此選單。' : ''}
          </p>
        )}
      </div>

      {showTurbo && !isFastH3 && !isLtx && !isSulphur3 && (
        <div className="flex items-center justify-between">
          <Label>TURBO</Label>
          <Switch
            checked={!!params.turboMode}
            onCheckedChange={(v) =>
              updateParams({ turboMode: v, sulphurTameLora: v ? false : params.sulphurTameLora })
            }
          />
        </div>
      )}

      {!isFastH3 && !isLtx && !isSulphur3 && !params.turboMode && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <Label>Sulphur 風格 LoRA（Tame）</Label>
            <Switch
              checked={!!params.sulphurTameLora}
              onCheckedChange={(v) =>
                updateParams({ sulphurTameLora: v, turboMode: v ? false : params.turboMode })
              }
            />
          </div>
          <p className="text-xs text-muted-foreground">
            疊在已裝 MiniMax H3 上；載入 strength 1.0（檔案已含逐層力度）。約 9.5&nbsp;GB LoRA，合計可能超過
            24&nbsp;GB 顯示記憶體。
          </p>
        </div>
      )}

      <div className="space-y-1.5">
        <Label>Seed</Label>
        <div className="flex items-center gap-2">
          <Input
            type="number"
            value={params.seed}
            onChange={(e) => updateParams({ seed: Number(e.target.value) })}
            className="font-mono"
          />
          <button
            onClick={() => updateParams({ seed: Math.floor(Math.random() * 1_000_000_000) })}
            className="rounded-md border p-2 text-muted-foreground hover:text-foreground"
            title="隨機 Seed"
          >
            <Dices className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}