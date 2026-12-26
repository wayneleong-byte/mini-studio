export type Mode =
  | 'text2img'
  | 'img2img'
  | 'img_edit'
  | 'pose_costume'
  | 'text2vid'
  | 'img2vid'
  | 'img_upscale'
  | 'vid_upscale'
  | 'text2music'
  | 'img23d'
  | 'ocr'
  | 'transcribe'
  | 'diarize'
  | 'facefusion'
  | 'scrapling'
  | 'custom';

export type MediaKind = 'image' | 'video' | 'audio' | '3d';

export interface MediaItem {
  filename: string;
  subfolder: string;
  type: string;
  kind: MediaKind;
  url: string;
  timestamp: number;
  originalWidth?: number;
  originalHeight?: number;
  fileSize?: number;
  isUpscaled?: boolean;
}

export interface GenerationParams {
  prompt: string;
  negativePrompt?: string;
  mode: Mode;

  // common
  seed: number;
  width: number;
  height: number;
  steps: number;
  cfg: number;
  batch: number;

  // img2img
  denoise?: number;
  imageName?: string;

  // qwen-image-2.1 / moss-image image edit
  refImages?: string[];
  resolution?: number;
  /** MOSS-Image Edit LoRA 的訓練佈局（兩個編碼節點必須同值）。 */
  mossEditFormat?: 'Moss-Image-Edit' | 'ai-toolkit' | 'ai-toolkit (kv_cache off)';

  // video
  duration?: number;
  fps?: number;
  turboMode?: boolean;
  /** 在已裝 MiniMax H3 上疊 Sulphur 風格 LoRA（Tame）；與 Turbo 互斥。預設 strength 1.0（檔案 reload_strength）。 */
  sulphurTameLora?: boolean;
  videoModelId?: 'minimax-h3' | 'sulphur-3' | 'fastvideo-fasth3' | 'ltx-2.3' | 'ltx-2.5';
  /** 已選的影片比例標籤（例如 `16:9`）；用於自訂寬高時維持比例按鈕選取。 */
  videoAspectRatio?: string;
  loraName?: string;
  firstFrameName?: string;
  lastFrameName?: string;

  // music (text2music)
  lyrics?: string;

  // upscale
  scale?: number;
  upscaleModel?: string;

  // model
  unetName?: string;
  clipName?: string;
  vaeName?: string;
  audioVaeName?: string;

  // custom workflow support
  customWorkflow?: Record<string, unknown>;
  localWorkflowId?: string;
  /** 從畫廊套用紀錄時，自訂面板用來覆寫提示詞／種子的一次性標記。 */
  historyApplyId?: string;

  // image model family (text2img)
  imageModelId?: string;
}

export type GenerationStatus =
  | 'idle'
  | 'queued'
  | 'running'
  | 'success'
  | 'error'
  | 'interrupted';

export interface HistoryRecord {
  id: string;
  timestamp: string;
  mode: Mode;
  prompt: string;
  params: GenerationParams;
  thumbnail: string;
  media: MediaItem[];
}
