import type { Mode } from '@/types/workflow';

export interface ModeMeta {
  id: Mode;
  label: string;
  description: string;
  /**
   * 側欄唯一鍵。未填時等於 id。
   * 多個「自定義」工作流捷徑共用 id: 'custom'，必須各自給 key。
   */
  key?: string;
  /** 選取後開啟自定義面板並自動載入此本機工作流（group::rel）。 */
  localWorkflowId?: string;
  /** 側欄小節；目前只用來在自訂工作流前加標題，不另做一套選單。 */
  section?: 'custom-workflows';
  /** 對應 sidebar 圖示鍵，預設用 id。 */
  icon?: Mode | 'character-sheet';
}

export const LOCAL_TOOL_MODES: Mode[] = ['ocr', 'transcribe', 'diarize', 'facefusion', 'scrapling'];

export function isLocalToolMode(id: Mode): boolean {
  return (LOCAL_TOOL_MODES as string[]).includes(id);
}

export function modeItemKey(mode: ModeMeta): string {
  return mode.key || mode.localWorkflowId || mode.id;
}

/** 本機自訂工作流側欄捷徑（檔案在 user/default/workflows 或 H3 Character Sheet）。 */
export const CUSTOM_WORKFLOW_ITEMS: ModeMeta[] = [
  {
    id: 'custom',
    key: 'custom-ph3-lora-t2i',
    localWorkflowId: 'user::p-h3-image_lora_text_to_image.json',
    section: 'custom-workflows',
    icon: 'text2img',
    label: 'p-h3-image LoRA 文生圖',
    description: '輸入文字提示詞，用 MiniMax H3 FL2VA 底模加上 p-h3-image LoRA 生成圖片。這不是文生圖裡的「p-h3-image（原裝 bf16 模型）」。',
  },
  {
    id: 'custom',
    key: 'custom-ph3-lora-edit',
    localWorkflowId: 'user::p-h3-image_lora_edit.json',
    section: 'custom-workflows',
    icon: 'img_edit',
    label: 'p-h3-image LoRA 圖片編輯',
    description: '上傳要改的圖與一張參考圖，用 MiniMax H3 FL2VA 底模加上 p-h3-image LoRA 做指令編輯。這不是圖片編輯裡的「p-h3-image（原裝 bf16 模型）」。',
  },
  {
    id: 'custom',
    key: 'custom-h3-sheet-single',
    localWorkflowId: 'h3-sheet::H3_Character_Sheet_Designer_wf.json',
    section: 'custom-workflows',
    icon: 'character-sheet',
    label: 'H3 角色設定表（單參考）',
    description: '上傳一張角色圖，生成正面、側面等角色設定表（H3 Character Sheet）',
  },
  {
    id: 'custom',
    key: 'custom-h3-sheet-multi',
    localWorkflowId: 'h3-sheet::H3_Character_Sheet_Designer_MultiReference_flat_wf.json',
    section: 'custom-workflows',
    icon: 'character-sheet',
    label: 'H3 角色設定表（多參考）',
    description: '以多張參考圖生成角色設定表，適合統一造型與多視角',
  },
  {
    id: 'custom',
    key: 'custom-h3-sheet-v13',
    localWorkflowId: 'h3-sheet::H3_Character_Sheet_Designer_v1.3.json',
    section: 'custom-workflows',
    icon: 'character-sheet',
    label: 'H3 角色設定表 v1.3（四圖）',
    description: '上傳一張角色圖，可再加最多三張參考圖，生成四視圖角色設定表',
  },
];

export const MODES: ModeMeta[] = [
  { id: 'text2img', label: '文生圖', description: '以文字提示詞生成圖片（Qwen-Image-2.1 / MOSS / MiniMax H3 Image / p-h3-image 原裝 bf16 / z-image）' },
  { id: 'img2img', label: 'z-image_i2i', description: '以圖片為參考生成新圖片' },
  {
    id: 'img_edit',
    label: '圖片編輯',
    description: '上傳參考圖，以文字指令編輯（Qwen-Image-2.1 / MOSS-Image 最多 10 張；p-h3-image 原裝 bf16 為要改的圖 + 一張參考圖）',
  },
  {
    id: 'pose_costume',
    label: '姿勢 × 服飾 × 人物',
    description: '將本機姿勢庫、可選的服飾庫與人物圖或文字描述融合成一張人物圖（本機 Qwen-Image-2.1 多參考編輯）。沒有服裝時視為不用衣服，用來檢查姿勢。',
    icon: 'pose_costume',
  },
  {
    id: 'text2vid',
    label: '文生影片',
    description: '以文字提示詞生成影片（MiniMax H3／LTX 2.3／LTX 2.5／FastH3）',
  },
  {
    id: 'img2vid',
    label: '圖生影片',
    description: '以首幀（可選尾幀）圖片生成影片（MiniMax H3／LTX 2.3／LTX 2.5／FastH3）',
  },
  { id: 'img_upscale', label: '圖片放大', description: '放大圖片解析度' },
  { id: 'vid_upscale', label: '影片放大', description: '放大影片解析度與畫質' },
  {
    id: 'text2music',
    label: '文生音樂',
    description: '以文字描述曲風與歌詞生成完整歌曲（MiniMax Music 3，輸出 MP3）',
  },
  {
    id: 'img23d',
    label: '圖片轉 3D',
    description: '以圖片生成帶貼圖的 3D 模型（TRELLIS 2，含去背景、重拓樑與 UV 烘焙，輸出 GLB）',
  },
  {
    id: 'ocr',
    label: '文件 OCR',
    description: '以本機 GLM-OCR 辨識圖片或 PDF 中的文字與表格（不經 ComfyUI）',
  },
  {
    id: 'transcribe',
    label: '語音轉文字',
    description: '以本機 Whisper large-v3-turbo 將音訊或影片轉成帶時間戳的文字（不經 ComfyUI）',
  },
  {
    id: 'diarize',
    label: '說話人分離',
    description: '以本機 pyannote community-1 標示說話人時段，可再疊加 Whisper 對稿（不經 ComfyUI）',
  },
  {
    id: 'facefusion',
    label: 'FaceFusion',
    description: '按需要啟動官方 FaceFusion Gradio（可能與 Comfy 爭用 5070 Ti，請錯開任務）',
  },
  {
    id: 'scrapling',
    label: 'Scrapling',
    description: '使用本機已安裝的 Scrapling Fetchers 擷取網頁內容',
  },
  ...CUSTOM_WORKFLOW_ITEMS,
  { id: 'custom', label: '自定義', description: '選擇其他本機工作流或上傳 JSON 後執行；常用工作流已列在上方側欄' },
];

export function getModeMeta(id: Mode, localWorkflowId?: string): ModeMeta {
  if (localWorkflowId) {
    const hit = MODES.find((m) => m.id === id && m.localWorkflowId === localWorkflowId);
    if (hit) return hit;
  }
  return MODES.find((m) => m.id === id && !m.localWorkflowId) || MODES[0];
}

export function getLocalWorkflowLabel(token: string): string | undefined {
  return MODES.find((m) => m.localWorkflowId === token)?.label;
}
