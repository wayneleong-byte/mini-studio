/**
 * 模型／模式對本機硬體的需求對照表。
 * 數字只收錄可核對來源（官方文件或註明推估方法的公開資料）；沒有可靠數字者 minVramGb 為 null → UI 顯示「未知」。
 * 此表只供建議，不會阻止用戶手動選擇模型。
 */

export type HardwareSourceKind = 'official' | 'estimate';

export interface HardwareSource {
  title: string;
  url: string;
  kind: HardwareSourceKind;
}

export interface HardwareRequirement {
  /** 與 image/video model family id 或模式鍵對齊 */
  id: string;
  label: string;
  category: 'image' | 'video' | 'audio' | '3d' | 'upscale' | 'other';
  /** 建議至少要有的 VRAM（GiB）；null = 未知 */
  minVramGb: number | null;
  /** 建議至少要有的系統記憶體（GiB）；null／省略 = 未知或不適用 */
  minRamGb?: number | null;
  /** 此數字適用的權重量化／建置說明 */
  buildNote: string;
  source: HardwareSource;
  notes?: string;
}

/**
 * 對照表：以 Mini Studio 目前預設／常用權重為準。
 * 更新模型預設檔名時請同步核對來源網頁。
 */
export const HARDWARE_REQUIREMENTS: HardwareRequirement[] = [
  {
    id: 'z-image',
    label: 'z-image（Z-Image-Turbo）',
    category: 'image',
    minVramGb: 16,
    buildNote: '官方說明可在 16GB VRAM 消費級裝置運行（8 步蒸餾）',
    source: {
      title: 'ComfyUI Z-Image-Turbo 教學',
      url: 'https://docs.comfy.org/tutorials/image/z-image/z-image-turbo',
      kind: 'official',
    },
  },
  {
    id: 'qwen-image-2.1',
    label: 'Qwen-Image-2.1（int8 預設）',
    category: 'image',
    minVramGb: 16,
    buildNote: '官方未公布 VRAM 表；公開整理依檔案大小＋offload：int8 組合可在 16GB 以下運行（較慢）',
    source: {
      title: 'Qwen Image 2.1 ComfyUI Guide（檔案／VRAM 整理）',
      url: 'https://comfyuimodels.com/qwen-image-2-1',
      kind: 'estimate',
    },
    notes: '非官方推估。本機預設為 int8 UNET + int8／w4a8 文字編碼器。',
  },
  {
    id: 'qwen-image-2.1-official',
    label: 'Qwen-Image-2.1（官方 T2I）',
    category: 'image',
    minVramGb: 16,
    buildNote: '同 Qwen-Image-2.1 int8 路線；另需 prompt enhancer 權重',
    source: {
      title: 'Qwen Image 2.1 ComfyUI Guide（檔案／VRAM 整理）',
      url: 'https://comfyuimodels.com/qwen-image-2-1',
      kind: 'estimate',
    },
    notes: '非官方推估。',
  },
  {
    id: 'qwen-image-2.1-9step',
    label: 'Qwen-Image-2.1（9 步工作流）',
    category: 'image',
    minVramGb: 16,
    buildNote: '同 Qwen int8 路線；另含 Turbo LoRA／PE／多個 LoRA，尖峰可能更高',
    source: {
      title: 'Qwen Image 2.1 ComfyUI Guide（檔案／VRAM 整理）',
      url: 'https://comfyuimodels.com/qwen-image-2-1',
      kind: 'estimate',
    },
    notes: '非官方推估；多 LoRA 時實際尖峰未有官方表，結果僅供參考。',
  },
  {
    id: 'moss-image',
    label: 'MOSS-Image（int8_convrot）',
    category: 'image',
    minVramGb: 7,
    buildNote: '依官方 int8 檔約 5.4GB＋約 25% 預留推估 ≈ 7GB（文字編碼器 offload）',
    source: {
      title: 'MOSS-Image VRAM requirements（KI-Heimlabor）',
      url: 'https://ki-heimlabor.de/en/models/moss-image/',
      kind: 'estimate',
    },
    notes: '非官方推估；ComfyUI 官方教學未給固定 VRAM 表。',
  },
  {
    id: 'minimax-h3-image',
    label: 'MiniMax H3 Image',
    category: 'image',
    minVramGb: null,
    buildNote: '目前未收錄可核對的 VRAM 數字',
    source: {
      title: '（無可靠公開表）',
      url: '',
      kind: 'estimate',
    },
  },
  {
    id: 'p-h3-image',
    label: 'p-h3-image（原裝 bf16）',
    category: 'image',
    minVramGb: null,
    buildNote: '目前未收錄可核對的 VRAM 數字',
    source: {
      title: '（無可靠公開表）',
      url: '',
      kind: 'estimate',
    },
  },
  {
    id: 'minimax-h3',
    label: 'MiniMax H3 影片（pruned_int8_convrot）',
    category: 'video',
    minVramGb: 21,
    buildNote: 'ComfyUI 官方 VRAM 表：pruned_int8_convrot = 21GB（模板預設）',
    source: {
      title: 'ComfyUI MiniMax H3 Video Generation Guide',
      url: 'https://docs.comfy.org/tutorials/video/minimax/minimax-h3',
      kind: 'official',
    },
    notes: '同表另有 pruned_w6a8 = 16GB。VRAM 緊時可用更小建置或 --lowvram／offload，但尖峰仍可能高於顯示記憶體。',
  },
  {
    id: 'sulphur-3',
    label: 'Sulphur-3（w4a8）',
    category: 'video',
    minVramGb: null,
    buildNote: '目前未收錄可核對的獨立 VRAM 數字（權重與 H3 不同）',
    source: {
      title: '（無可靠公開表）',
      url: '',
      kind: 'estimate',
    },
  },
  {
    id: 'fastvideo-fasth3',
    label: 'FastVideo FastH3（8 步）',
    category: 'video',
    minVramGb: 21,
    buildNote: '與 MiniMax H3 同系列模板；官方 H3 表對 pruned_int8_convrot 列 21GB，FastH3 未另列獨立表，暫對照同建置',
    source: {
      title: 'ComfyUI MiniMax H3 Video Generation Guide',
      url: 'https://docs.comfy.org/tutorials/video/minimax/minimax-h3',
      kind: 'estimate',
    },
    notes: '非獨立官方 FastH3 VRAM 表；若日後官方另刊數字應改此列。',
  },
  {
    id: 'ltx-2.3',
    label: 'LTX 2.3',
    category: 'video',
    minVramGb: 32,
    minRamGb: 32,
    buildNote: 'LTX 官方系統需求頁以 LTX-2.5 為準列出最低 32GB+ VRAM、32GB RAM；2.3 未另刊更低門檻，暫對照同一官方最低線',
    source: {
      title: 'LTX System Requirements',
      url: 'https://docs.ltx.io/open-source-model/getting-started/system-requirements/',
      kind: 'estimate',
    },
    notes: '官方頁標題針對 LTX-2.5；2.3 若有獨立較低需求應改此列。',
  },
  {
    id: 'ltx-2.5',
    label: 'LTX 2.5',
    category: 'video',
    minVramGb: 32,
    minRamGb: 32,
    buildNote: '官方最低：NVIDIA GPU 32GB+ VRAM、32GB 系統記憶體',
    source: {
      title: 'LTX System Requirements',
      url: 'https://docs.ltx.io/open-source-model/getting-started/system-requirements/',
      kind: 'official',
    },
    notes: '建議配置為 A100 80GB／H100、64GB+ RAM。',
  },
  {
    id: 'music3',
    label: '文生音樂（MiniMax Music 3）',
    category: 'audio',
    minVramGb: 23,
    buildNote: 'Hugging Face Diffusers：完整 bf16 pipeline 約需 ~23GB VRAM',
    source: {
      title: 'Hugging Face MiniMax Music 3（Reduce memory usage）',
      url: 'https://huggingface.co/docs/diffusers/api/pipelines/minimax_music3',
      kind: 'official',
    },
    notes: 'ComfyUI 若用 int8／offload，實際尖峰可能較低，但官方未另給 Comfy 專表。',
  },
  {
    id: 'img2_3d',
    label: '圖片轉 3D（TRELLIS.2 int8）',
    category: '3d',
    minVramGb: 24,
    buildNote: '製造商規格至少 24GB；社群／整理站指 ComfyUI int8 模板曾在 12GB 級卡跑通（不保證）',
    source: {
      title: 'TRELLIS.2 VRAM requirements（含製造商 24GB 說明）',
      url: 'https://ki-heimlabor.de/en/models/trellis-2/',
      kind: 'official',
    },
    notes: '以製造商 24GB 為「適合」門檻；低於 24GB 時標為勉強／不足並提示 int8 路線不保證。',
  },
  {
    id: 'upscale_img',
    label: '圖片放大（SeedVR2／RealESRGAN）',
    category: 'upscale',
    minVramGb: null,
    buildNote: '目前未收錄可核對的固定 VRAM 數字（視解析度與模型而變）',
    source: {
      title: '（無可靠公開表）',
      url: '',
      kind: 'estimate',
    },
  },
  {
    id: 'upscale_video',
    label: '影片放大（SeedVR2）',
    category: 'upscale',
    minVramGb: null,
    buildNote: '目前未收錄可核對的固定 VRAM 數字',
    source: {
      title: '（無可靠公開表）',
      url: '',
      kind: 'estimate',
    },
  },
];

export function getHardwareRequirement(id: string): HardwareRequirement | undefined {
  return HARDWARE_REQUIREMENTS.find((r) => r.id === id);
}
