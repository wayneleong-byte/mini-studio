import type { ComfyUISystemStats } from '@/types/comfyui';
import {
  HARDWARE_REQUIREMENTS,
  type HardwareRequirement,
  type HardwareSourceKind,
} from '@/lib/hardware-requirements';

export type FitLevel = 'suitable' | 'marginal' | 'insufficient' | 'unknown';

export interface DetectedHardware {
  gpuName: string;
  vramTotalBytes: number;
  vramFreeBytes: number;
  vramTotalGb: number;
  ramTotalBytes: number | null;
  ramFreeBytes: number | null;
  ramTotalGb: number | null;
  comfyuiVersion: string | null;
  os: string | null;
}

export interface FitResult {
  requirement: HardwareRequirement;
  level: FitLevel;
  levelLabel: string;
  reason: string;
  sourceKind: HardwareSourceKind;
}

const GIB = 1024 ** 3;

export function bytesToGb(bytes: number): number {
  return bytes / GIB;
}

export function detectHardware(info: ComfyUISystemStats | null | undefined): DetectedHardware | null {
  if (!info?.devices?.length) return null;
  const device = info.devices[0];
  const ramTotal = info.system?.ram_total ?? null;
  const ramFree = info.system?.ram_free ?? null;
  return {
    gpuName: device.name || '未知 GPU',
    vramTotalBytes: device.vram_total || 0,
    vramFreeBytes: device.vram_free || 0,
    vramTotalGb: bytesToGb(device.vram_total || 0),
    ramTotalBytes: ramTotal,
    ramFreeBytes: ramFree ?? null,
    ramTotalGb: ramTotal != null ? bytesToGb(ramTotal) : null,
    comfyuiVersion: info.system?.comfyui_version ?? null,
    os: info.system?.os ?? null,
  };
}

export function fitLevelLabel(level: FitLevel): string {
  switch (level) {
    case 'suitable':
      return '適合';
    case 'marginal':
      return '勉強';
    case 'insufficient':
      return '不足';
    default:
      return '未知';
  }
}

/**
 * 依偵測到的總 VRAM／RAM 對照需求。
 * - 適合：VRAM ≥ 需求
 * - 勉強：VRAM ≥ 需求的 75%（且低於需求）
 * - 不足：更低
 * - 未知：無可靠需求數字
 * 系統 RAM 若有需求且偵測得到，不足時會把等級至少降為「勉強」或維持「不足」。
 */
export function evaluateFit(req: HardwareRequirement, hw: DetectedHardware): FitResult {
  const sourceKind = req.source.kind;

  if (req.minVramGb == null) {
    return {
      requirement: req,
      level: 'unknown',
      levelLabel: fitLevelLabel('unknown'),
      reason: '沒有可核對的 VRAM 需求數字，無法判斷。你仍可手動選擇此模型。',
      sourceKind,
    };
  }

  const vram = hw.vramTotalGb;
  const need = req.minVramGb;
  let level: FitLevel;
  let reason: string;

  // 消費級「N GB」卡常見回報略低於 N GiB（例如 16GB ≈ 15.9 GiB），容許 0.25 GiB。
  const meets = vram + 0.25 >= need;
  const marginal = !meets && vram + 0.25 >= need * 0.75;
  if (meets) {
    level = 'suitable';
    reason = `偵測 VRAM ${vram.toFixed(1)} GiB（對照需求 ${need} GB；已含 0.25 GiB 標稱容差）（${req.buildNote}）。`;
  } else if (marginal) {
    level = 'marginal';
    reason = `偵測 VRAM ${vram.toFixed(1)} GB 低於需求 ${need} GB，但達到 75% 以上。可能需 --lowvram／offload 或降解析度；不保證穩定。`;
  } else {
    level = 'insufficient';
    reason = `偵測 VRAM ${vram.toFixed(1)} GB 明顯低於需求 ${need} GB（${req.buildNote}）。`;
  }

  if (req.minRamGb != null) {
    if (hw.ramTotalGb == null) {
      reason += ' 系統記憶體需求為 ' + req.minRamGb + ' GB，但目前無法從 ComfyUI 讀取 RAM。';
    } else if (hw.ramTotalGb < req.minRamGb) {
      reason += ` 系統 RAM ${hw.ramTotalGb.toFixed(1)} GB < 需求 ${req.minRamGb} GB。`;
      if (level === 'suitable') level = 'marginal';
      else if (level === 'marginal') level = 'insufficient';
    }
  }

  if (sourceKind === 'estimate') {
    reason += '（需求數字來自非官方整理／對照，僅供參考。）';
  }

  return {
    requirement: req,
    level,
    levelLabel: fitLevelLabel(level),
    reason,
    sourceKind,
  };
}

export function evaluateAllFits(hw: DetectedHardware): FitResult[] {
  return HARDWARE_REQUIREMENTS.map((req) => evaluateFit(req, hw));
}

export function evaluateFitById(id: string, hw: DetectedHardware | null): FitResult | null {
  if (!hw) return null;
  const req = HARDWARE_REQUIREMENTS.find((r) => r.id === id);
  if (!req) return null;
  return evaluateFit(req, hw);
}
