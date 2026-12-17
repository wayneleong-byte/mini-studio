import path from 'node:path';
import { comfyInputDir, comfyOutputDir } from '@/lib/machine-paths';

export const COMFY_OUTPUT_DIR = comfyOutputDir();
export const COMFY_INPUT_DIR = comfyInputDir();

export type MediaFolderKind = 'output' | 'input';

export function rootForType(type: string): string | null {
  if (type === 'output') return COMFY_OUTPUT_DIR;
  if (type === 'input') return COMFY_INPUT_DIR;
  return null;
}

export function resolveSafeMediaPath(
  type: string,
  subfolder: string | undefined,
  filename: string,
): { ok: true; path: string; root: string } | { ok: false; error: string } {
  const root = rootForType(type);
  if (!root) return { ok: false, error: '只允許 Comfy 的 output 或 input 資料夾' };
  if (!filename || filename !== path.basename(filename) || filename.includes('\0')) {
    return { ok: false, error: '檔名不合法' };
  }
  const parts = (subfolder || '')
    .replace(/\\/g, '/')
    .split('/')
    .filter((p) => p && p !== '.');
  if (parts.some((p) => p === '..' || p.includes('\0') || p.includes(':'))) {
    return { ok: false, error: '路徑不合法' };
  }
  const target = path.resolve(root, ...parts, filename);
  const rel = path.relative(path.resolve(root), target);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) {
    return { ok: false, error: '路徑超出允許資料夾' };
  }
  return { ok: true, path: target, root };
}

