/** Allowlisted official / local workflow files on this Comfy install. */

import { comfyInstallRoot } from '@/lib/machine-paths';

export const COMFY_ROOT = comfyInstallRoot();

export const BLUEPRINTS_DIR = `${COMFY_ROOT}\\blueprints`;
export const USER_WORKFLOWS_DIR = `${COMFY_ROOT}\\user\\default\\workflows`;
export const H3_SHEET_DIR = `${COMFY_ROOT}\\custom_nodes\\H3-Character-Sheet-Designer\\workflows`;

export interface StudioWorkflowDef {
  id: string;
  label: string;
  /** Path relative to COMFY_ROOT, using backslash or forward slash. */
  relPath: string;
  kind: 'official-blueprint' | 'user-workflow';
  /** When set, only these Comfy groups stay active; other groups are bypassed. */
  enableGroups?: string[];
}

export const STUDIO_WORKFLOWS: StudioWorkflowDef[] = [
  { id: 'ltx-2.5-t2v', label: 'Text to Video (LTX-2.5)', relPath: 'blueprints/Text to Video (LTX-2.5).json', kind: 'official-blueprint' },
  { id: 'ltx-2.5-i2v', label: 'Image to Video (LTX-2.5)', relPath: 'blueprints/Image to Video (LTX-2.5).json', kind: 'official-blueprint' },
  { id: 'ltx-2.5-flf2v', label: 'First & Last Frame to Video (LTX-2.5)', relPath: 'blueprints/First & Last Frame to Video (LTX-2.5).json', kind: 'official-blueprint' },
  { id: 'ltx-2.3-t2v', label: 'Text to Video (LTX-2.3)', relPath: 'blueprints/Text to Video (LTX-2.3).json', kind: 'official-blueprint' },
  { id: 'ltx-2.3-i2v', label: 'Image to Video (LTX-2.3)', relPath: 'blueprints/Image to Video (LTX-2.3).json', kind: 'official-blueprint' },
  { id: 'ltx-2.3-flf2v', label: 'First-Last-Frame to Video (LTX-2.3)', relPath: 'blueprints/First-Last-Frame to Video (LTX-2.3).json', kind: 'official-blueprint' },
  { id: 'z-image-turbo-t2i', label: 'Text to Image (Z-Image-Turbo)', relPath: 'blueprints/Text to Image (Z-Image-Turbo).json', kind: 'official-blueprint' },
  { id: 'qwen-official-t2i', label: 'Qwen-Image-2.1-T2I-official', relPath: 'user/default/workflows/Qwen-Image-2.1-T2I-official.json', kind: 'user-workflow' },
  { id: 'qwen-9step', label: 'Qwen-9步生圖工作流', relPath: 'user/default/workflows/Qwen-9步生圖工作流.json', kind: 'user-workflow', enableGroups: ['Qwen-image21-生图'] },
  { id: 'ph3-t2i', label: 'p-h3-image_text_to_image', relPath: 'user/default/workflows/p-h3-image_text_to_image.json', kind: 'user-workflow' },
  { id: 'ph3-edit', label: 'p-h3-image_edit', relPath: 'user/default/workflows/p-h3-image_edit.json', kind: 'user-workflow' },
];

export const LOCAL_WORKFLOW_EXCLUDE = [
  /furina-lingerie-adult-api/i,
];

export function resolveStudioPath(relPath: string): string {
  const cleaned = relPath.replace(/\\/g, '/').replace(/^\/+/, '');
  if (cleaned.includes('..')) throw new Error('invalid path');
  return `${COMFY_ROOT}/${cleaned}`.replace(/\//g, '\\');
}

export function getStudioWorkflow(id: string): StudioWorkflowDef | undefined {
  return STUDIO_WORKFLOWS.find((w) => w.id === id);
}

export function pickLtxWorkflowId(videoModelId?: string, mode?: string, lastFrameName?: string): string | null {
  const fam = videoModelId === 'ltx-2.3' ? 'ltx-2.3' : videoModelId === 'ltx-2.5' ? 'ltx-2.5' : null;
  if (!fam) return null;
  if (mode === 'img2vid' && lastFrameName) return `${fam}-flf2v`;
  if (mode === 'img2vid') return `${fam}-i2v`;
  return `${fam}-t2v`;
}
