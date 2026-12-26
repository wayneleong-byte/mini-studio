export type ImageModelKind =
  | 'z-image'
  | 'qwen-image-2.1'
  | 'qwen-image-2.1-official'
  | 'qwen-image-2.1-9step'
  | 'moss-image'
  | 'minimax-h3-image'
  | 'p-h3-image';

export interface ImageModelFamily {
  id: string;
  kind: ImageModelKind;
  label: string;
  description: string;
  /** CLIPLoader 的 type 參數（各家族的文字編碼器格式不同）。 */
  clipType: string;
  /** 是否支援「圖片編輯」指令編輯（多參考圖）。 */
  supportsEdit?: boolean;
  /** 編輯模式使用的 LoRA（接在 UNET 之後）。 */
  editLoraName?: string;
  /** 額外必要權重（例如 prompt enhancer／upsampler），未齊會標「權重未齊」。 */
  extraRequired?: string[];
  /** 編輯模式的建議取樣參數（未提供時沿用 recommended）。 */
  editRecommended?: {
    steps: number;
    cfg: number;
  };
  defaults: {
    unetName: string;
    clipName: string;
    vaeName: string;
  };
  recommended: {
    steps: number;
    cfg: number;
  };
  /** 載入官方／本機工作流的目錄 id（交由 /api/studio-workflows）。 */
  studioWorkflowId?: string;
  editStudioWorkflowId?: string;
}

export const MOSS_DEFAULT_NEGATIVE = 'nsfw, worst quality, bad anatomy, watermark, jpeg artifact';

export const IMAGE_MODEL_FAMILIES: ImageModelFamily[] = [
  {
    id: 'z-image',
    kind: 'z-image',
    label: 'z-image',
    description: 'Z-Image-Turbo：快速出圖，CFG 固定 1，較少步數即可',
    clipType: 'lumina2',
    defaults: {
      unetName: 'z_image_turbo_bf16.safetensors',
      clipName: 'qwen_3_4b.safetensors',
      vaeName: 'ae.safetensors',
    },
    recommended: { steps: 8, cfg: 1 },
    studioWorkflowId: 'z-image-turbo-t2i',
  },
  {
    id: 'qwen-image-2.1',
    kind: 'qwen-image-2.1',
    label: 'Qwen-Image-2.1',
    description: '原生 2K、支援畫面文字排版與透明背景，品質需要較多步數',
    clipType: 'qwen_image',
    supportsEdit: true,
    defaults: {
      unetName: 'qwen_image_2.1_int8_convrot.safetensors',
      clipName: 'qwen3vl_8b_int8_convrot.safetensors',
      vaeName: 'qwen_image_2.1_vae_bf16.safetensors',
    },
    recommended: { steps: 25, cfg: 2 },
  },
  {
    id: 'qwen-image-2.1-official',
    kind: 'qwen-image-2.1-official',
    label: 'Qwen-Image-2.1（官方 T2I）',
    description: '本機官方 Qwen-Image-2.1-T2I 工作流；另需 prompt enhancer 權重',
    clipType: 'qwen_image',
    defaults: {
      unetName: 'qwen_image_2.1_int8_convrot.safetensors',
      clipName: 'qwen3vl_8b_int8_convrot.safetensors',
      vaeName: 'qwen_image_2.1_vae_bf16.safetensors',
    },
    extraRequired: ['qwen3.5_9b_qwen_image_2.1_pe_t2i.int8_convrot.safetensors'],
    recommended: { steps: 25, cfg: 2 },
    studioWorkflowId: 'qwen-official-t2i',
  },
  {
    id: 'qwen-image-2.1-9step',
    kind: 'qwen-image-2.1-9step',
    label: 'Qwen-Image-2.1（9 步工作流）',
    description: '本機「Qwen-9步生圖工作流」；缺 LoRA／PE 時會標權重未齊，不會改用替代檔',
    clipType: 'qwen_image',
    defaults: {
      unetName: 'qwen_image_2.1_int8_convrot.safetensors',
      clipName: 'qwen3vl_8b_int8_convrot.safetensors',
      vaeName: 'qwen_image_2.1_vae_bf16.safetensors',
    },
    extraRequired: [
      'qwen_image_2.1_turbo_int8_convrot.safetensors',
      'qwen3.5_9b_qwen_image_2.1_pe_t2i.int8_convrot.safetensors',
      'qwen3.5_9b_qwen_image_2.1_pe_i2i.int8_convrot.safetensors',
      'qwen3vl_8b_bf16.safetensors',
      'Qwen2.1_万物移除Remove_GH.safetensors',
      'Qwen2.1_扩图_GH_3750.safetensors',
      'Qwen21-换头bfs_head_v1.1_qwen_2.1.safetensors',
      'Qwen21-换身bfs_body_swap_v1.0_qwen_2.1.safetensors',
      '一致性无偏移_GH_V1.0.safetensors',
    ],
    recommended: { steps: 9, cfg: 1 },
    studioWorkflowId: 'qwen-9step',
  },
  {
    id: 'qwen-image-2.1-turbo',
    kind: 'qwen-image-2.1',
    label: 'Qwen-Image-2.1 Turbo（INT8）',
    description: 'FreeVideo 圖像模型 Qwen-Image-2.1 Turbo INT8：固定 8 步、CFG 1',
    clipType: 'qwen_image',
    defaults: {
      unetName: 'qwen_image_2.1_turbo_int8_convrot.safetensors',
      clipName: 'qwen3vl_8b_int8_convrot.safetensors',
      vaeName: 'qwen_image_2.1_vae_bf16.safetensors',
    },
    recommended: { steps: 8, cfg: 1 },
  },
  {
    id: 'moss-image',
    kind: 'moss-image',
    label: 'MOSS-Image',
    description:
      '5B 單流 DiT，中英文字排版準確、支援佈局框；編輯走 Edit LoRA，只改指令描述的部分',
    clipType: 'moss_image',
    supportsEdit: true,
    editLoraName: 'moss_image_edit_lora_rank_64_bf16.safetensors',
    editRecommended: { steps: 30, cfg: 4 },
    defaults: {
      unetName: 'moss_image_sft_int8_convrot.safetensors',
      clipName: 'qwen3.5_9b_w4a8_gptq.safetensors',
      vaeName: 'flux2-vae_small.safetensors',
    },
    recommended: { steps: 30, cfg: 3 },
  },
  {
    id: 'minimax-h3-image',
    kind: 'minimax-h3-image',
    label: 'MiniMax H3 Image',
    description: 'MiniMax H3 Image（本機 w4a8）：6 步、無需 CFG，適合文生圖',
    clipType: 'minimax',
    defaults: {
      unetName: 'minimax_h3_image_pruned_w4a8.safetensors',
      clipName: 'qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors',
      vaeName: 'minimax_h3_image_vae_fp16.safetensors',
    },
    recommended: { steps: 6, cfg: 1 },
  },
  {
    id: 'minimax-h3-image-int8',
    kind: 'minimax-h3-image',
    label: 'MiniMax H3 Image（INT8）',
    description: 'FreeVideo 圖像模型 MiniMax H3 Image pruned INT8：6 步、無需 CFG',
    clipType: 'minimax',
    defaults: {
      unetName: 'minimax_h3_image_pruned_int8_convrot.safetensors',
      clipName: 'qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors',
      vaeName: 'minimax_h3_image_vae_fp16.safetensors',
    },
    recommended: { steps: 6, cfg: 1 },
  },
  {
    id: 'p-h3-image',
    kind: 'p-h3-image',
    label: 'p-h3-image（原裝 bf16 模型）',
    description: '專用模型 p-h3-image_bf16.safetensors，8 步文生圖／指令編輯，含 prompt upsampler。與側欄「p-h3-image LoRA」（底模 MiniMax H3 FL2VA + LoRA）不是同一條路徑。',
    clipType: 'minimax',
    supportsEdit: true,
    extraRequired: ['p-h3-image_prompt_upsampler_bf16.safetensors'],
    editRecommended: { steps: 8, cfg: 1 },
    defaults: {
      unetName: 'p-h3-image_bf16.safetensors',
      clipName: 'p-h3-image_text_encoder_bf16.safetensors',
      vaeName: 'p-h3-image_vae_bf16.safetensors',
    },
    recommended: { steps: 8, cfg: 1 },
    studioWorkflowId: 'ph3-t2i',
    editStudioWorkflowId: 'ph3-edit',
  },
];

export function getImageModelFamily(id?: string): ImageModelFamily {
  return IMAGE_MODEL_FAMILIES.find((f) => f.id === id) || IMAGE_MODEL_FAMILIES[0];
}

/** 支援指令編輯的模型（圖片編輯模式的下拉選單來源）。 */
export function getEditImageModelFamilies(): ImageModelFamily[] {
  return IMAGE_MODEL_FAMILIES.filter((f) => f.supportsEdit);
}

/** 預設的可編輯模型（Qwen-Image-2.1）。 */
export function getDefaultEditModelId(): string {
  return getEditImageModelFamilies()[0]?.id ?? 'qwen-image-2.1';
}
