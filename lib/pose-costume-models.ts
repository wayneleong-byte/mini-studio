export interface PoseCostumeRefSlots {
  poseName?: string;
  characterName?: string;
  costumeName?: string;
}

/** Qwen：姿勢先行。p-h3-edit：圖 1 是要編輯的人物；圖 2 為姿勢，或在沒有姿勢圖時改為服裝。 */
export type PoseCostumeFigureLayout = 'pose-first' | 'character-edit';

export type PoseCostumeRefRole = 'character' | 'pose' | 'costume';

export interface PoseCostumeRefPlan {
  refs: string[];
  image1Role?: PoseCostumeRefRole;
  image2Role?: PoseCostumeRefRole;
  /** 已選但因模型最多兩張而沒有送入的槽位（不會暗中丟掉且不提示） */
  omitted?: PoseCostumeRefRole[];
  warning?: string;
  /** 沒有姿勢圖、以服裝作為圖 2，並保留人物原有姿勢 */
  clothesNoPose?: boolean;
}

export interface PoseCostumeModelOption {
  id: string;
  label: string;
  shortLabel: string;
  description: string;
  recommended: { steps: number; cfg: number };
  figureLayout: PoseCostumeFigureLayout;
  /** 若有值，生成必須走 Mini Studio 既有 studio 工作流，而不是 Qwen 模板。 */
  editStudioWorkflowId?: string;
  usesFixedSampler: boolean;
  samplerNote: string;
  maxRefImages: number;
  requiresCharacterImage: boolean;
  requiredFiles: string[];
}

export const DEFAULT_POSE_COSTUME_MODEL_ID = 'qwen-image-2.1';

export const POSE_COSTUME_MODELS: PoseCostumeModelOption[] = [
  {
    id: 'qwen-image-2.1',
    label: 'Qwen-Image-2.1（多參考編輯）',
    shortLabel: 'Qwen-Image-2.1',
    description:
      '本機 Qwen-Image-2.1 多參考編輯，可同時提交姿勢、人物與服飾參考。建議 25 步、CFG 2（約 1.5–2.5）。',
    recommended: { steps: 25, cfg: 2 },
    figureLayout: 'pose-first',
    usesFixedSampler: false,
    samplerNote: '建議 25 步、CFG 2。CFG 過高（例如 7）容易放大臉部、不跟姿勢圖比例。',
    maxRefImages: 10,
    requiresCharacterImage: false,
    requiredFiles: [
      'qwen_image_2.1_int8_convrot.safetensors',
      'qwen3vl_8b_int8_convrot.safetensors',
      'qwen_image_2.1_vae_bf16.safetensors',
    ],
  },
  {
    id: 'p-h3-image',
    label: 'p-h3-image（原裝 bf16）',
    shortLabel: 'p-h3-image bf16',
    description:
      '走本機已驗證的 p-h3-image_edit 工作流（原裝 bf16 權重）。圖 1 為要編輯的人物。有姿勢圖時，圖 2 為姿勢參考；沒有姿勢圖但有服裝圖時，圖 2 改為服裝參考，並保留人物原有姿勢，只換衣。最多兩張。工作流使用固定 8 步 sigma 與內建引導，面板的 Steps／CFG 不會改到採樣。',
    recommended: { steps: 8, cfg: 1 },
    figureLayout: 'character-edit',
    editStudioWorkflowId: 'ph3-edit',
    usesFixedSampler: true,
    samplerNote:
      '此工作流使用固定 8 步 sigma 與內建引導，面板 Steps／CFG 不會改到採樣。需要人物圖。圖 2 可為姿勢圖；若沒有姿勢圖、改上傳服裝圖，則保留人物原有姿勢只換衣。若人物、姿勢、服裝三張都在，此模型無法同時送入第三張，請改選 Qwen-Image-2.1，或先移除姿勢圖／服裝圖其中一張。',
    maxRefImages: 2,
    requiresCharacterImage: true,
    requiredFiles: [
      'p-h3-image_bf16.safetensors',
      'p-h3-image_text_encoder_bf16.safetensors',
      'p-h3-image_vae_bf16.safetensors',
      'p-h3-image_prompt_upsampler_bf16.safetensors',
    ],
  },
];

export function getPoseCostumeModel(id?: string | null): PoseCostumeModelOption {
  return POSE_COSTUME_MODELS.find((item) => item.id === id) || POSE_COSTUME_MODELS[0];
}

export function isPoseCostumeModelId(id?: string | null): boolean {
  return POSE_COSTUME_MODELS.some((item) => item.id === id);
}

/**
 * 依模型決定參考圖傳送順序與取捨說明。
 * Qwen：姿勢、人物、服飾。
 * p-h3-edit：圖 1＝人物（要編輯）。
 *   有姿勢圖時，圖 2＝姿勢（若同時有服裝圖，服裝圖不會送入，必須在面板說清）。
 *   沒有姿勢圖但有服裝圖時，圖 2＝服裝（保留人物原有姿勢，只換衣）。
 */
export function planPoseCostumeRefImages(
  modelId: string | undefined,
  slots: PoseCostumeRefSlots,
): PoseCostumeRefPlan {
  const model = getPoseCostumeModel(modelId);
  if (model.figureLayout === 'character-edit') {
    const omitted: PoseCostumeRefRole[] = [];
    let image2Role: PoseCostumeRefRole | undefined;
    let image2: string | undefined;
    if (slots.poseName) {
      image2Role = 'pose';
      image2 = slots.poseName;
      if (slots.costumeName) omitted.push('costume');
    } else if (slots.costumeName) {
      image2Role = 'costume';
      image2 = slots.costumeName;
    }
    const refs = [slots.characterName, image2]
      .filter((name): name is string => Boolean(name))
      .slice(0, model.maxRefImages);
    const clothesNoPose = Boolean(slots.characterName && !slots.poseName && slots.costumeName);
    const warning = omitted.includes('costume')
      ? `${model.shortLabel} 最多兩張參考。本輪會送圖 1＝人物、圖 2＝姿勢；已選的服裝圖不會送進工作流。若要同時使用姿勢與服裝參考圖，請改選 Qwen-Image-2.1，或先移除姿勢圖／服裝圖其中一張。`
      : undefined;
    return {
      refs,
      image1Role: slots.characterName ? 'character' : undefined,
      image2Role,
      omitted: omitted.length ? omitted : undefined,
      warning,
      clothesNoPose,
    };
  }
  return {
    refs: [slots.poseName, slots.characterName, slots.costumeName]
      .filter((name): name is string => Boolean(name))
      .slice(0, model.maxRefImages),
  };
}

export function collectPoseCostumeRefImagesForModel(
  modelId: string | undefined,
  slots: PoseCostumeRefSlots,
): string[] {
  return planPoseCostumeRefImages(modelId, slots).refs;
}
