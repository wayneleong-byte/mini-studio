import { sanitizeFilenamePrefix } from '@/lib/blueprint-apply';
import type { EditableParam, ParsedWorkflow } from '@/lib/workflow-parser';
import type { WorkflowNode } from '@/types/comfyui';

export const PH3_ASPECT_RATIOS = [
  '1:1 (Square)',
  '4:3 (Landscape)',
  '3:4 (Portrait)',
  '3:2 (Landscape)',
  '2:3 (Portrait)',
  '16:9 (Landscape)',
  '9:16 (Portrait)',
];

export const PLACEHOLDER_IMAGE = /^(example\.(png|jpe?g|webp)|krea2_00327_\.webp|20261029222345-mossLUC.*\.webp)$/i;

export type ImageSlot = {
  key: string;
  nodeId: string;
  label: string;
  required: boolean;
  optional: boolean;
};

export type CustomWorkflowKind =
  | 'ph3-lora-t2i'
  | 'ph3-lora-edit'
  | 'h3-sheet-single'
  | 'h3-sheet-multi'
  | 'h3-sheet-v13'
  | 'generic';

export interface CustomWorkflowProfile {
  kind: CustomWorkflowKind;
  help: string;
  images: ImageSlot[];
  promptKey?: string;
  promptLabel: string;
  promptPlaceholder: string;
  seedKey?: string;
  aspectKey?: string;
  megapixelsKey?: string;
  editMegapixelsKey?: string;
  upsamplerKey?: string;
  loraStrengthKey?: string;
  primaryParamKeys: string[];
}

function titleOf(node?: WorkflowNode): string {
  return String(node?._meta?.title || '').trim();
}

function isConn(v: unknown): boolean {
  return Array.isArray(v) && v.length === 2 && (typeof v[0] === 'string' || typeof v[0] === 'number');
}

export function kindFromWorkflowId(id?: string): CustomWorkflowKind {
  if (!id) return 'generic';
  if (id.includes('p-h3-image_lora_text_to_image')) return 'ph3-lora-t2i';
  if (id.includes('p-h3-image_lora_edit')) return 'ph3-lora-edit';
  if (id.includes('H3_Character_Sheet_Designer_v1.3')) return 'h3-sheet-v13';
  if (id.includes('H3_Character_Sheet_Designer_MultiReference')) return 'h3-sheet-multi';
  if (id.includes('H3_Character_Sheet_Designer_wf')) return 'h3-sheet-single';
  return 'generic';
}

function imageLabel(kind: CustomWorkflowKind, node: WorkflowNode, index: number, total: number): { label: string; required: boolean } {
  const t = titleOf(node).toLowerCase();
  if (kind === 'ph3-lora-edit' || /image_1|edited/.test(t)) {
    if (/image_1|edited/.test(t) || (index === 0 && kind === 'ph3-lora-edit')) {
      return { label: '要編輯的圖（image_1／Picture 1）', required: true };
    }
    if (/image_2|reference/.test(t) || index === 1) {
      return { label: '參考圖（image_2／Picture 2，建議上傳）', required: false };
    }
  }
  if (kind.startsWith('h3-sheet')) {
    if (/character|角色/.test(t) || index === 0) {
      return { label: '上傳角色基本圖', required: true };
    }
    const n = t.match(/(\d+)/)?.[1] || String(index);
    return { label: `參考圖 ${n}（可選）`, required: false };
  }
  if (/image_1|edited/.test(t)) return { label: '要編輯的圖（第 1 張）', required: true };
  if (/image_2|reference/.test(t)) return { label: '參考圖（第 2 張）', required: false };
  if (total === 1) return { label: '上傳圖片', required: true };
  return { label: `圖片 ${index + 1}`, required: index === 0 };
}

function sortLoaders(entries: Array<[string, WorkflowNode]>): Array<[string, WorkflowNode]> {
  const rank = (id: string, node: WorkflowNode) => {
    const t = titleOf(node).toLowerCase();
    if (/character/.test(t) || /image_1|edited/.test(t)) return 0;
    if (/reference image 1|image_2/.test(t)) return 1;
    if (/reference image 2/.test(t)) return 2;
    if (/reference image 3/.test(t)) return 3;
    if (/reference/.test(t)) return 10;
    return 20 + Number.parseInt(id, 10) || 0;
  };
  return [...entries].sort((a, b) => rank(a[0], a[1]) - rank(b[0], b[1]));
}

function findPromptKey(workflow: Record<string, WorkflowNode>): string | undefined {
  const entries = Object.entries(workflow);
  const request = entries.find(([, n]) => n.class_type === 'PrimitiveStringMultiline' && /request/i.test(titleOf(n)));
  if (request) return `${request[0]}.value`;
  const multi = entries.find(([, n]) => n.class_type === 'PrimitiveStringMultiline' && !/system\s*prompt|系统提示/i.test(titleOf(n)));
  if (multi) return `${multi[0]}.value`;
  const text = entries.find(([, n]) => typeof n.inputs?.prompt === 'string' && !isConn(n.inputs.prompt));
  if (text) return `${text[0]}.prompt`;
  const text2 = entries.find(([, n]) => typeof n.inputs?.text === 'string' && !isConn(n.inputs.text));
  if (text2) return `${text2[0]}.text`;
  return undefined;
}

function findKey(workflow: Record<string, WorkflowNode>, classType: string, input: string, titleRe?: RegExp): string | undefined {
  const hit = Object.entries(workflow).find(([, n]) => {
    if (n.class_type !== classType) return false;
    if (titleRe && !titleRe.test(titleOf(n))) return false;
    return input in (n.inputs || {}) && !isConn(n.inputs[input]);
  });
  return hit ? `${hit[0]}.${input}` : undefined;
}

function helpFor(kind: CustomWorkflowKind): string {
  switch (kind) {
    case 'ph3-lora-t2i':
      return '輸入提示詞，用 MiniMax H3 FL2VA 底模加上 p-h3-image LoRA 生成圖片。這與文生圖裡的「p-h3-image（原裝 bf16 模型）」不是同一條路徑。';
    case 'ph3-lora-edit':
      return '請先上傳要改的圖（第 1 張）。第 2 張是參考圖（例如要搬過去的物件或風格）。提示詞可用 <Picture 1>、<Picture 2> 指稱這兩張圖。';
    case 'h3-sheet-single':
      return '請先上傳一張角色基本圖，再執行工作流，生成正面、側面等角色設定表。此工作流會改用本機已安裝的 H3 Character Sheet Designer v1.2.2 節點。';
    case 'h3-sheet-multi':
      return '請先上傳角色基本圖。若有其他角度或配件，可再上傳最多兩張參考圖後執行。此工作流會改用本機已安裝的 H3 Character Sheet Designer v1.3.0 節點。';
    case 'h3-sheet-v13':
      return '請先上傳角色基本圖（必填）。可再加最多三張參考圖（服裝、髮型、道具等），不必全部上傳。';
    default:
      return '上方是這個工作流較常用的輸入與參數。請先補齊必要圖片，再按「執行工作流」。';
  }
}

const RETIRED_H3_SHEET_NODES: Record<string, string> = {
  H3CharacterSheetDesignerReference: 'H3CharacterSheetDesignerReference13',
  H3CharacterSheetDesignerMultiReference: 'H3CharacterSheetDesignerReferenceV13',
};

/** 工作流自帶、但本機 Comfy 沒有的模型檔名 → 已安裝的相容替代。 */
const LOCAL_MODEL_ALIASES: Record<string, string> = {
  'minimax\\DasiwaMinimaxH3_dasiwaHybridV2_int8.safetensors': 'minimax_h3_fl2va_pruned_int8_convrot.safetensors',
  'minimax/DasiwaMinimaxH3_dasiwaHybridV2_int8.safetensors': 'minimax_h3_fl2va_pruned_int8_convrot.safetensors',
  'DasiwaMinimaxH3_dasiwaHybridV2_int8.safetensors': 'minimax_h3_fl2va_pruned_int8_convrot.safetensors',
  'minimax\\DasiwaMinimaxH3_dasiwaHybridV4_int8.safetensors': 'minimax_h3_fl2va_pruned_int8_convrot.safetensors',
  'minimax/DasiwaMinimaxH3_dasiwaHybridV4_int8.safetensors': 'minimax_h3_fl2va_pruned_int8_convrot.safetensors',
  'DasiwaMinimaxH3_dasiwaHybridV4_int8.safetensors': 'minimax_h3_fl2va_pruned_int8_convrot.safetensors',
  'minimax\\minimax_h3_fl2va_pruned_int8_convrot.safetensors': 'minimax_h3_fl2va_pruned_int8_convrot.safetensors',
  'minimax/minimax_h3_fl2va_pruned_int8_convrot.safetensors': 'minimax_h3_fl2va_pruned_int8_convrot.safetensors',
  'minimax_h3_fl2va_bf16.safetensors': 'minimax_h3_fl2va_pruned_int8_convrot.safetensors',
  'minimax\\minimax_h3_fl2va_bf16.safetensors': 'minimax_h3_fl2va_pruned_int8_convrot.safetensors',
  'minimax/minimax_h3_fl2va_bf16.safetensors': 'minimax_h3_fl2va_pruned_int8_convrot.safetensors',
  'qwen3vl_32b_minimax_h3_int8_convrot.safetensors': 'qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors',
};

const MODEL_INPUT_KEYS = new Set([
  'unet_name',
  'ckpt_name',
  'vae_name',
  'clip_name',
  'model_name',
  'lora_name',
]);

function normalizeModelName(name: string): string {
  const trimmed = name.trim();
  const slash = trimmed.replace(/\\/g, '/');
  const back = trimmed.replace(/\//g, '\\');
  const base = slash.split('/').pop() || trimmed;
  return (
    LOCAL_MODEL_ALIASES[trimmed] ||
    LOCAL_MODEL_ALIASES[slash] ||
    LOCAL_MODEL_ALIASES[back] ||
    LOCAL_MODEL_ALIASES[base] ||
    trimmed
  );
}

export function remapMissingLocalModels(
  workflow: Record<string, WorkflowNode>,
): Record<string, WorkflowNode> {
  const result: Record<string, WorkflowNode> = JSON.parse(JSON.stringify(workflow));
  for (const node of Object.values(result)) {
    for (const [key, value] of Object.entries(node.inputs || {})) {
      if (typeof value !== 'string') continue;
      if (!MODEL_INPUT_KEYS.has(key) && !key.endsWith('_name')) continue;
      const next = normalizeModelName(value);
      if (next !== value) node.inputs[key] = next;
    }
  }
  return result;
}

const V13_STATE_DEFAULTS = {
  hand_state: 'reference',
  clothing_mode: 'garment',
  clothing_type: 'reference',
  footwear_state: 'reference',
} as const;

function findDesignerNode(
  workflow: Record<string, WorkflowNode>,
): [string, WorkflowNode] | undefined {
  return Object.entries(workflow).find(
    ([, n]) => typeof n.class_type === 'string' && n.class_type.startsWith('H3CharacterSheetDesigner'),
  );
}

function findCharacterLoaderId(workflow: Record<string, WorkflowNode>): string | undefined {
  const loaders = sortLoaders(
    Object.entries(workflow).filter(([, n]) => n.class_type === 'LoadImage' && typeof n.inputs?.image === 'string'),
  );
  return loaders[0]?.[0];
}

/** 舊 Multi schema 3 缺 v1.2.2/v1.3 必要欄位，且 reference_roles 少了第 3 張。 */
export function normalizeH3SheetStateJson(raw: unknown, kind: 'legacy-v2' | 'multi-v3'): unknown {
  if (kind === 'legacy-v2') return raw;
  let state: Record<string, unknown>;
  try {
    state = typeof raw === 'string' ? (JSON.parse(raw) as Record<string, unknown>) : { ...(raw as Record<string, unknown>) };
  } catch {
    return raw;
  }
  if (!state || typeof state !== 'object') return raw;
  const next: Record<string, unknown> = { ...V13_STATE_DEFAULTS, ...state, schema_version: 3 };
  for (const [k, v] of Object.entries(V13_STATE_DEFAULTS)) {
    if (typeof next[k] !== 'string') next[k] = v;
  }
  const rolesIn = (next.reference_roles && typeof next.reference_roles === 'object'
    ? (next.reference_roles as Record<string, unknown>)
    : {}) as Record<string, unknown>;
  next.reference_roles = {
    reference_image_1: typeof rolesIn.reference_image_1 === 'string' ? rolesIn.reference_image_1 : 'same_character',
    reference_image_2: typeof rolesIn.reference_image_2 === 'string' ? rolesIn.reference_image_2 : 'same_character',
    reference_image_3: typeof rolesIn.reference_image_3 === 'string' ? rolesIn.reference_image_3 : 'same_character',
  };
  return JSON.stringify(next);
}

/**
 * v1.3.0 起套件不再註冊舊節點名稱，但工作流檔仍保留。
 * 把已卸載的 Designer / MultiReference 改接到本機仍有的 v1.2.2 / v1.3.0 節點，並接上角色圖。
 */
const V13_DESIGNER_TYPES = new Set([
  'H3CharacterSheetDesignerReferenceV13',
  'H3CharacterSheetDesignerMultiReference',
]);

/** V13 驗證 schema 3 必須有這四個欄位；values 合併後也要再跑一次。 */
export function ensureV13SheetState(
  workflow: Record<string, WorkflowNode>,
): Record<string, WorkflowNode> {
  for (const node of Object.values(workflow)) {
    if (!V13_DESIGNER_TYPES.has(node.class_type)) continue;
    node.inputs.state_json = normalizeH3SheetStateJson(node.inputs.state_json, 'multi-v3');
  }
  return workflow;
}

export function remapRetiredH3SheetNodes(
  workflow: Record<string, WorkflowNode>,
): Record<string, WorkflowNode> {
  const result: Record<string, WorkflowNode> = JSON.parse(JSON.stringify(workflow));
  for (const node of Object.values(result)) {
    const target = RETIRED_H3_SHEET_NODES[node.class_type];
    if (!target) continue;
    const from = node.class_type;
    node.class_type = target;
    if (from === 'H3CharacterSheetDesignerMultiReference') {
      node.inputs.state_json = normalizeH3SheetStateJson(node.inputs.state_json, 'multi-v3');
    }
    if (!isConn(node.inputs.character_image) || !result[String((node.inputs.character_image as [string, number])[0])]) {
      const loaderId = findCharacterLoaderId(result);
      if (loaderId) node.inputs.character_image = [loaderId, 0];
    }
  }
  return result;
}

/** 為多參考角色表補上未接線的參考圖 LoadImage，讓面板可以上傳。 */
export function ensureOptionalImageLoaders(
  workflow: Record<string, WorkflowNode>,
  kind: CustomWorkflowKind,
): Record<string, WorkflowNode> {
  const result: Record<string, WorkflowNode> = JSON.parse(JSON.stringify(workflow));
  if (kind === 'h3-sheet-multi') {
    const host = findDesignerNode(result);
    if (host) {
      const slots = ['reference_image_1', 'reference_image_2'];
      slots.forEach((slot, i) => {
        const existing = host[1].inputs[slot];
        if (isConn(existing) && result[String((existing as [string, number])[0])]) return;
        const id = `ref_load_${i + 1}`;
        if (!result[id]) {
          result[id] = {
            class_type: 'LoadImage',
            inputs: { image: '' },
            _meta: { title: `Reference Image ${i + 1}`, optional: true, bypassed: true },
          };
        }
        host[1].inputs[slot] = [id, 0];
      });
    }
  }
  return result;
}

export function buildProfile(
  workflow: Record<string, WorkflowNode>,
  localWorkflowId?: string,
): CustomWorkflowProfile {
  const kind = kindFromWorkflowId(localWorkflowId);
  const loaders = sortLoaders(
    Object.entries(workflow).filter(([, n]) => n.class_type === 'LoadImage' && typeof n.inputs?.image === 'string'),
  );
  const images: ImageSlot[] = loaders.map(([id, node], index) => {
    const { label, required } = imageLabel(kind, node, index, loaders.length);
    const optional = Boolean(node._meta?.optional || node._meta?.bypassed) || !required;
    return {
      key: `${id}.image`,
      nodeId: id,
      label,
      required,
      optional,
    };
  });

  const editMp = findKey(workflow, 'ImageScaleToTotalPixels', 'megapixels', /4\s*MP/i);
  const anyMp = findKey(workflow, 'ImageScaleToTotalPixels', 'megapixels');

  const profile: CustomWorkflowProfile = {
    kind,
    help: helpFor(kind),
    images,
    promptKey: findPromptKey(workflow),
    promptLabel: kind.includes('edit') ? '編輯指令' : '提示詞',
    promptPlaceholder: kind.includes('edit')
      ? '例如：把 <Picture 2> 的帽子戴到 <Picture 1> 的人身上'
      : kind.startsWith('h3-sheet')
        ? '角色表通常不需提示詞；如工作流有文字欄可在此修改'
        : '描述你想要的影像…',
    seedKey: findKey(workflow, 'RandomNoise', 'noise_seed') || findKey(workflow, 'KSampler', 'seed'),
    aspectKey: findKey(workflow, 'ResolutionSelector', 'aspect_ratio'),
    megapixelsKey: findKey(workflow, 'ResolutionSelector', 'megapixels'),
    editMegapixelsKey: editMp || (kind.includes('edit') ? anyMp : undefined),
    upsamplerKey: findKey(workflow, 'ComfySwitchNode', 'switch', /upsampler/i) || findKey(workflow, 'ComfySwitchNode', 'switch'),
    loraStrengthKey: findKey(workflow, 'LoraLoaderBypassModelOnly', 'strength_model') || findKey(workflow, 'LoraLoaderModelOnly', 'strength_model'),
    primaryParamKeys: [],
  };

  if (kind.startsWith('h3-sheet')) {
    profile.promptKey = undefined;
    profile.upsamplerKey = undefined;
  }
  if (kind === 'h3-sheet-single' || kind === 'h3-sheet-multi') {
    // 這兩張圖的 Switch／取樣細節不必放在主介面
    profile.loraStrengthKey = undefined;
  }

  profile.primaryParamKeys = [
    profile.promptKey,
    profile.seedKey,
    profile.aspectKey,
    profile.megapixelsKey,
    profile.editMegapixelsKey,
    profile.upsamplerKey,
    profile.loraStrengthKey,
    ...images.map((s) => s.key),
  ].filter((k): k is string => Boolean(k));

  return profile;
}

export function isJunkParam(param: EditableParam, workflow: Record<string, WorkflowNode>): boolean {
  const input = param.key.split('.').slice(1).join('.');
  if (input === 'upload' || input.startsWith('widget_')) return true;
  if (input === 'control_after_generate') return true;
  const node = workflow[param.nodeId];
  if (!node) return true;
  if (isConn(node.inputs[input])) return true;
  if (node.class_type === 'LoadImage' && input === 'image') return true;
  return false;
}

export function isPlaceholderImage(name: unknown): boolean {
  if (typeof name !== 'string') return true;
  const n = name.trim();
  return !n || PLACEHOLDER_IMAGE.test(n);
}

export function currentImageName(values: Record<string, unknown>, key: string): string | null {
  const v = values[key];
  if (typeof v !== 'string' || isPlaceholderImage(v)) return null;
  return v;
}

export function validateRequiredImages(
  profile: CustomWorkflowProfile,
  values: Record<string, unknown>,
): string | null {
  const missing = profile.images.filter((slot) => slot.required && !currentImageName(values, slot.key));
  if (missing.length === 0) return null;
  return `請先${missing.map((s) => s.label).join('、')}，才能執行工作流`;
}

export function syncAspectStringFormat(
  workflow: Record<string, WorkflowNode>,
  values: Record<string, unknown>,
  aspectValue: unknown,
): Record<string, unknown> {
  const next = { ...values };
  const ratio = String(aspectValue || '')
    .split(' ')[0]
    .trim();
  if (!/^\d+:\d+$/.test(ratio)) return next;
  for (const [id, node] of Object.entries(workflow)) {
    if (node.class_type !== 'StringFormat') continue;
    const current = (typeof values[`${id}.f_string`] === 'string' ? values[`${id}.f_string`] : node.inputs.f_string) as unknown;
    if (typeof current !== 'string' || !current.includes('Aspect ratio:')) continue;
    next[`${id}.f_string`] = current.replace(/Aspect ratio:\s*[^\n]+/, `Aspect ratio: ${ratio}`);
  }
  return next;
}

export function finalizeCustomWorkflow(
  workflow: Record<string, WorkflowNode>,
  values: Record<string, unknown>,
  profile: CustomWorkflowProfile,
): Record<string, WorkflowNode> {
  const result: Record<string, WorkflowNode> = JSON.parse(
    JSON.stringify(remapRetiredH3SheetNodes(workflow)),
  );

  for (const [key, value] of Object.entries(values)) {
    const dot = key.indexOf('.');
    if (dot <= 0) continue;
    const nodeId = key.slice(0, dot);
    const inputKey = key.slice(dot + 1);
    if (!result[nodeId]) continue;
    result[nodeId].inputs[inputKey] = value;
  }

  // 沒用到的可選 LoadImage（仍是空白或範例檔）不要送給 Comfy，否則會去找 example.png。
  const drop = new Set<string>();
  for (const slot of profile.images) {
    const name = result[slot.nodeId]?.inputs?.image;
    if (isPlaceholderImage(name)) {
      if (slot.required) continue;
      drop.add(slot.nodeId);
    }
  }
  for (const id of drop) delete result[id];
  for (const node of Object.values(result)) {
    for (const [k, v] of Object.entries(node.inputs || {})) {
      if (isConn(v) && drop.has(String((v as [string, number])[0]))) {
        delete node.inputs[k];
      }
    }
  }

  for (const node of Object.values(result)) {
    if (typeof node.inputs?.filename_prefix === 'string') {
      node.inputs.filename_prefix = sanitizeFilenamePrefix(node.inputs.filename_prefix);
    }
    // LoadImage 的 upload 小部件不必送給 Comfy
    if (node.class_type === 'LoadImage' && 'upload' in node.inputs) {
      delete node.inputs.upload;
    }
  }

  // values 來自 parse 時的原始參數，會把已補齊的 state_json / unet_name 覆寫回去，必須最後再做一次。
  ensureV13SheetState(result);
  return remapMissingLocalModels(result);
}

export function overlayHistoryValues(
  values: Record<string, unknown>,
  profile: CustomWorkflowProfile,
  params: { prompt?: string; seed?: number; width?: number; height?: number },
): Record<string, unknown> {
  const next = { ...values };
  if (profile.promptKey && params.prompt) next[profile.promptKey] = params.prompt;
  if (profile.seedKey && typeof params.seed === 'number' && params.seed >= 0) next[profile.seedKey] = params.seed;
  if (profile.megapixelsKey && params.width && params.height) {
    const mp = Math.max(0.1, Math.round(((params.width * params.height) / 1_000_000) * 10) / 10);
    next[profile.megapixelsKey] = mp;
  }
  return next;
}

export function applyEnhance(parsed: ParsedWorkflow, localWorkflowId?: string): {
  workflow: Record<string, WorkflowNode>;
  params: EditableParam[];
  profile: CustomWorkflowProfile;
} {
  const kind = kindFromWorkflowId(localWorkflowId);
  const workflow = remapMissingLocalModels(
    ensureOptionalImageLoaders(remapRetiredH3SheetNodes(parsed.workflow), kind),
  );
  // 為新注入的 LoadImage 補上可編參數
  const extraParams: EditableParam[] = [];
  for (const [id, node] of Object.entries(workflow)) {
    if (parsed.workflow[id]) continue;
    if (node.class_type === 'LoadImage') {
      extraParams.push({
        key: `${id}.image`,
        nodeId: id,
        label: 'image',
        type: 'string',
        value: node.inputs.image ?? '',
      });
    }
  }
  const profile = buildProfile(workflow, localWorkflowId);
  const params = [...parsed.params, ...extraParams].map((param) => {
    if (typeof param.value !== 'string') return param;
    const node = workflow[param.nodeId];
    if (
      (param.key.endsWith('.state_json') || param.label === 'state_json') &&
      node &&
      V13_DESIGNER_TYPES.has(node.class_type)
    ) {
      const next = normalizeH3SheetStateJson(param.value, 'multi-v3');
      return typeof next === 'string' && next !== param.value ? { ...param, value: next } : param;
    }
    const next = normalizeModelName(param.value);
    return next === param.value ? param : { ...param, value: next };
  });
  return { workflow, params, profile };
}
