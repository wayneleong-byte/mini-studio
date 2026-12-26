import type { GenerationParams, Mode } from '@/types/workflow';
import { getImageModelFamily } from '@/lib/image-models';
import { getVideoModelFamily, getVideoRequiredFiles } from '@/lib/video-models';
import { comfyuiClient } from '@/lib/comfyui-client';

export const OFFICIAL_H3_TURBO_LORA =
  'minimax_h3_fl2v_turbo_8step_v1.0_comfyui_bf16.safetensors';

export const SULPHUR_TAME_LORA =
  'minimax_S3_tuned_Tame.safetensors';

const MODEL_FOLDERS = [
  'checkpoints',
  'diffusion_models',
  'text_encoders',
  'vae',
  'loras',
  'clip_vision',
  'upscale_models',
  'audio_encoders',
  'latent_upscale_models',
  'model_patches',
  'background_removal',
] as const;

export interface Readiness {
  ready: boolean;
  missing: string[];
}

function basename(name: string): string {
  const parts = name.replace(/\\/g, '/').split('/');
  return (parts[parts.length - 1] || name).toLowerCase();
}

export function hasModel(index: Set<string>, fileName: string): boolean {
  const key = basename(fileName);
  if (index.has(key)) return true;
  for (const item of index) {
    if (item === key || item.endsWith('/' + key) || item.endsWith('\\' + key)) return true;
  }
  return false;
}

export function buildModelIndex(names: string[]): Set<string> {
  const index = new Set<string>();
  for (const name of names) {
    const lower = name.toLowerCase();
    index.add(lower);
    index.add(basename(name));
  }
  return index;
}

export function requiredFilesFor(mode: Mode, params: Partial<GenerationParams>): string[] {
  switch (mode) {
    case 'text2img': {
      const family = getImageModelFamily(params.imageModelId);
      return [
        family.defaults.unetName,
        family.defaults.clipName,
        family.defaults.vaeName,
        ...(family.extraRequired ?? []),
      ];
    }
    case 'img2img': {
      const family = getImageModelFamily('z-image');
      return [family.defaults.unetName, family.defaults.clipName, family.defaults.vaeName];
    }
    case 'img_edit': {
      const family = getImageModelFamily(params.imageModelId);
      const files = [family.defaults.unetName, family.defaults.clipName, family.defaults.vaeName, ...(family.extraRequired ?? [])];
      if (family.editLoraName) files.push(family.editLoraName);
      return files;
    }
    case 'pose_costume': {
      const family = getImageModelFamily(params.imageModelId || 'qwen-image-2.1');
      return [family.defaults.unetName, family.defaults.clipName, family.defaults.vaeName, ...(family.extraRequired ?? [])];
    }
    case 'text2vid':
    case 'img2vid': {
      const family = getVideoModelFamily(params.videoModelId);
      const files = getVideoRequiredFiles(family, {
        mode: mode,
        lastFrameName: params.lastFrameName,
      });
      if (family.id === 'minimax-h3' && params.turboMode) {
        files.push(params.loraName || OFFICIAL_H3_TURBO_LORA);
      }
      if (family.id === 'minimax-h3' && params.sulphurTameLora && !params.turboMode) {
        files.push(SULPHUR_TAME_LORA);
      }
      return files;
    }
    case 'img_upscale':
      return [params.upscaleModel || 'RealESRGAN_x4plus.safetensors'];
    case 'vid_upscale':
      return [
        params.vaeName || 'seedvr2_ema_vae_fp16.safetensors',
        'seedvr2_3b_int8_convrot.safetensors',
      ];
    case 'text2music':
      return [
        'minimax_music3_dit_fp16.safetensors',
        'minimax_music3_text_encoder_pruned_int8_convrot.safetensors',
        'minimax_music3_dav.safetensors',
      ];
    case 'img23d':
      return [
        'birefnet.safetensors',
        'dino_v3_L_naf_fp32.safetensors',
        'trellis_2_shape_vae_bf16.safetensors',
        'trellis_2_texture_vae_bf16.safetensors',
        'trellis_2_int8_convrot.safetensors',
      ];
    case 'ocr':
    case 'transcribe':
    case 'diarize':
    case 'custom':
    default:
      return [];
  }
}

export function evaluateReadiness(index: Set<string>, files: string[]): Readiness {
  const missing = files.filter((f) => !hasModel(index, f));
  return { ready: missing.length === 0, missing };
}

export function formatMissing(missing: string[]): string {
  if (missing.length === 0) return '';
  const short = missing.map((f) => f.replace(/^.*[\\/]/, ''));
  return short.join('、');
}

let cachedIndex: Set<string> | null = null;
let inflight: Promise<Set<string>> | null = null;

export function getCachedModelIndex(): Set<string> | null {
  return cachedIndex;
}

export async function loadModelIndex(host: string, authHeader?: string): Promise<Set<string>> {
  if (!host) return cachedIndex ?? new Set();
  if (inflight) return inflight;
  inflight = (async () => {
    const names: string[] = [];
    await Promise.all(
      MODEL_FOLDERS.map(async (folder) => {
        const r = await comfyuiClient.listModels(folder, host, authHeader);
        if (r.ok) names.push(...r.data.map((m) => m.name));
      }),
    );
    cachedIndex = buildModelIndex(names);
    return cachedIndex;
  })();
  try {
    return await inflight;
  } finally {
    inflight = null;
  }
}

export function clearModelIndex(): void {
  cachedIndex = null;
}
