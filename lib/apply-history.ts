import { getImageModelFamily, IMAGE_MODEL_FAMILIES } from '@/lib/image-models';
import { getModeMeta } from '@/lib/modes';
import { VIDEO_MODEL_FAMILIES } from '@/lib/video-models';
import { useGenerationStore } from '@/stores/generation-store';
import { useSettingsStore } from '@/stores/settings-store';
import type { GenerationParams, HistoryRecord, Mode } from '@/types/workflow';

export interface HistoryApplyResult {
  applied: string[];
  skipped: string[];
  summary: string;
  detail: string;
}

function videoLabel(id?: string, turbo?: boolean): string | undefined {
  const v = VIDEO_MODEL_FAMILIES.find((f) => f.id === id);
  if (!v) return undefined;
  return turbo ? `${v.label}（Turbo）` : v.label;
}

export function describeHistoryModel(params: GenerationParams, mode: Mode): string {
  if (mode === 'custom') {
    const named = params.localWorkflowId ? getModeMeta('custom', params.localWorkflowId).label : '';
    return named || '自訂工作流';
  }
  if (mode === 'text2vid' || mode === 'img2vid') {
    return videoLabel(params.videoModelId, params.turboMode) || getModeMeta(mode).label;
  }
  if (params.imageModelId) {
    const f = IMAGE_MODEL_FAMILIES.find((x) => x.id === params.imageModelId);
    if (f) return f.label;
  }
  return getModeMeta(mode).label;
}

export function applyHistoryRecord(record: HistoryRecord): HistoryApplyResult {
  const applied: string[] = [];
  const skipped: string[] = [];
  const src = record.params || ({} as GenerationParams);
  const mode: Mode = src.mode || record.mode;
  const params: GenerationParams = {
    ...src,
    mode,
    prompt: src.prompt || record.prompt || '',
  };

  if (params.prompt) applied.push('提示詞');
  else skipped.push('提示詞（此紀錄沒有提示詞）');
  if (params.negativePrompt) applied.push('負向提示詞');
  if (params.width && params.height) applied.push(`尺寸 ${params.width}×${params.height}`);
  if (typeof params.steps === 'number') applied.push(`步數 ${params.steps}`);
  if (typeof params.cfg === 'number') applied.push(`CFG ${params.cfg}`);
  if (typeof params.seed === 'number') applied.push(`種子 ${params.seed}`);

  if (mode === 'custom') {
    delete params.customWorkflow;
    if (params.localWorkflowId) {
      applied.push(`工作流（${getModeMeta('custom', params.localWorkflowId).label}）`);
      params.historyApplyId = record.id;
    } else {
      skipped.push('模型／工作流（此紀錄沒有可還原的自訂工作流編號，無法自動載入）');
    }
  } else if (mode === 'text2img' || mode === 'img_edit' || mode === 'img2img') {
    const family = IMAGE_MODEL_FAMILIES.find((f) => f.id === params.imageModelId);
    if (family) {
      if (mode === 'img_edit' && !family.supportsEdit) {
        skipped.push(`模型（${family.label} 不支援圖片編輯，未改動目前模型）`);
        delete params.imageModelId;
      } else {
        applied.push(`模型（${family.label}）`);
      }
    } else if (params.imageModelId) {
      skipped.push(`模型（紀錄中的「${params.imageModelId}」已不在清單內，無法套用）`);
      delete params.imageModelId;
    } else {
      skipped.push('模型（此紀錄沒有儲存模型選項，無法還原）');
    }
  } else if (mode === 'text2vid' || mode === 'img2vid') {
    const label = videoLabel(params.videoModelId, params.turboMode);
    if (label) applied.push(`模型（${label}）`);
    else skipped.push('模型（此紀錄沒有可還原的影片模型）');
  } else {
    applied.push(`模式（${getModeMeta(mode).label}）`);
  }

  // 先寫入參數，再切模式，避免面板掛載時讀到舊的模型選項。
  useGenerationStore.getState().setParams(params);
  useSettingsStore.getState().setMode(mode, params.localWorkflowId);

  const summary = skipped.length
    ? `已套用${applied.length ? applied.join('、') : '可還原的欄位'}。${skipped.join('；')}。`
    : `已套用：${applied.join('、') || '設定'}`;
  const detail = skipped.length ? skipped.join('；') : '';
  return { applied, skipped, summary, detail };
}
