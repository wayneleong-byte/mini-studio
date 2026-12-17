import { getExpressionPromptLine } from '@/lib/pose-costume-expressions';
import {
  getPoseCostumeModel,
  type PoseCostumeFigureLayout,
} from '@/lib/pose-costume-models';


export const POSE_COSTUME_RECOMMENDED_CFG = 2;
export const POSE_COSTUME_CFG_SOFT_MAX = 2.5;
export const POSE_COSTUME_CFG_HIGH = 4;

export const POSE_ANGLE_OPTIONS = [
  { id: 'auto', label: '依姿勢圖參考線自動跟隨' },
  { id: 'front', label: '正面' },
  { id: 'diag', label: '斜側' },
  { id: 'side', label: '側面' },
  { id: 'back', label: '背面' },
  { id: 'high', label: '俯視' },
  { id: 'low', label: '仰視' },
] as const;

export type PoseAngleOptionId = (typeof POSE_ANGLE_OPTIONS)[number]['id'];

export function getPoseAngleLabel(id: string): string | undefined {
  return POSE_ANGLE_OPTIONS.find((item) => item.id === id)?.label;
}

export function getPoseCostumeCfgAdvice(cfg: number, modelId?: string): {
  level: 'ok' | 'soft' | 'high';
  message: string;
} {
  const model = getPoseCostumeModel(modelId);
  if (model.usesFixedSampler) {
    return {
      level: 'ok',
      message: model.samplerNote,
    };
  }
  if (cfg >= POSE_COSTUME_CFG_HIGH) {
    return {
      level: 'high',
      message: `目前 CFG 為 ${cfg}，遠高於 ${model.shortLabel} 建議值 ${model.recommended.cfg}。Qwen-Image-2.1 多參考編輯在高 CFG（例如 7）時容易放大臉部、頭身比失控，並較不跟隨姿勢參考圖的比例與朝向。建議改回 ${model.recommended.cfg}（約 1.5–2.5）。`,
    };
  }
  if (cfg > POSE_COSTUME_CFG_SOFT_MAX) {
    return {
      level: 'soft',
      message: `目前 CFG 為 ${cfg}，略高於 ${model.shortLabel} 建議範圍 1.5–2.5。若出現頭部偏大或角度被拉回正面，請先把 CFG 降回 ${model.recommended.cfg}。`,
    };
  }
  return {
    level: 'ok',
    message: model.samplerNote,
  };
}

export interface PoseCostumePromptInput {
  hasCharacterImage: boolean;
  hasPoseImage: boolean;
  hasCostumeImage: boolean;
  characterText?: string;
  poseText?: string;
  costumeText?: string;
  extra?: string;
  poseAngleLabel?: string;
  expressionId?: string;
  figureLayout?: PoseCostumeFigureLayout;
  modelId?: string;
}

export interface PoseCostumeRefSlots {
  poseName?: string;
  characterName?: string;
  costumeName?: string;
}

/**
 * 參考圖傳送順序：姿勢先行約束構圖與頭身比，再放人物身份，最後才是服飾。
 * 必須與 buildPoseCostumePrompt 的圖號一致。
 */
export function collectPoseCostumeRefImages(slots: PoseCostumeRefSlots): string[] {
  return [slots.poseName, slots.characterName, slots.costumeName].filter((name): name is string => Boolean(name));
}

function clean(text?: string): string {
  return (text || '').trim();
}

export function hasCostumeReference(input: Pick<PoseCostumePromptInput, 'hasCostumeImage' | 'costumeText'>): boolean {
  return Boolean(input.hasCostumeImage || clean(input.costumeText));
}

export function buildPoseCostumePrompt(input: PoseCostumePromptInput): string {
  const lines: string[] = [];
  const useCostume = hasCostumeReference(input);
  const layout: PoseCostumeFigureLayout = input.figureLayout || 'pose-first';
  const characterEdit = layout === 'character-edit';
  const clothesNoPose = characterEdit && !input.hasPoseImage && input.hasCostumeImage;
  const dropsCostumeImage = characterEdit && input.hasPoseImage && input.hasCostumeImage;

  if (characterEdit) {
    if (clothesNoPose) {
      lines.push(
        '任務：編輯圖 1（<Picture 1>）的人物，只更換其服裝，使其穿上圖 2（<Picture 2>）服飾參考中的穿搭。必須保留圖 1 人物原有的姿勢、動作、朝向、頭身比例、取景與構圖。不要改變肢體位置，不要發明新動作，不要換成另一個姿勢。只換衣，不改姿勢。',
      );
    } else if (useCostume && !dropsCostumeImage) {
      lines.push(
        '任務：編輯圖 1（<Picture 1>）的人物，使其做出圖 2（<Picture 2>）姿勢參考中的動作與構圖，並按文字採用指定穿搭。不要沿用圖 1 的正面特寫構圖。',
      );
    } else if (dropsCostumeImage && clean(input.costumeText)) {
      lines.push(
        '任務：編輯圖 1（<Picture 1>）的人物，使其做出圖 2（<Picture 2>）姿勢參考中的動作與構圖，並按文字採用指定穿搭。不要沿用圖 1 的正面特寫構圖。本輪沒有把服裝圖送入工作流。',
      );
    } else {
      lines.push(
        '任務：編輯圖 1（<Picture 1>）的人物，使其正確做出圖 2（<Picture 2>）姿勢參考中的動作、朝向與頭身比例。本次沒有服裝參考，視為不用衣服：不要添加新的服裝設計，不要使用預設服裝或額外發明一套穿搭。若人物參考可見裸肩或原有衣著狀態，必須保持該狀態，只改變姿勢、比例與朝向。',
      );
    }
  } else if (useCostume) {
    lines.push('任務：生成一張完整的人物成圖，將指定人物、動作與穿搭融合在同一個自然場景中。');
  } else {
    lines.push(
      '任務：生成一張完整的人物成圖，用來核對人物是否正確做出姿勢參考中的動作。本次沒有服裝參考，視為不用衣服：不要添加新的服裝設計，不要使用預設服裝或額外發明一套穿搭。若人物參考可見裸肩或原有衣著狀態，必須保持該狀態，只改變姿勢、比例與朝向。',
    );
  }
  lines.push('');
  lines.push('輸入職責：');

  // 圖號必須跟該模型的傳送順序一致
  let poseFig = 0;
  let charFig = 0;
  let costumeFig = 0;
  if (characterEdit) {
    if (input.hasCharacterImage) charFig = 1;
    if (input.hasPoseImage) {
      poseFig = input.hasCharacterImage ? 2 : 1;
    } else if (input.hasCostumeImage) {
      costumeFig = input.hasCharacterImage ? 2 : 1;
    }
  } else {
    let n = 0;
    poseFig = input.hasPoseImage ? ++n : 0;
    charFig = input.hasCharacterImage ? ++n : 0;
    costumeFig = input.hasCostumeImage ? ++n : 0;
  }

  const characterText = clean(input.characterText) || (charFig ? (clothesNoPose ? '依人物參考保留可見身份、畫風與原有姿勢' : '依人物參考保留可見身份與畫風') : '');
  const poseText = clean(input.poseText) || (poseFig ? '依姿勢參考採用其動作、重心、頭身比例與視角' : '');
  const costumeText = clean(input.costumeText);
  const angle = clean(input.poseAngleLabel);

  if (poseFig) {
    lines.push(
      `圖 ${poseFig} — 姿勢與構圖主參考（優先約束取景、頭身比例、朝向與動作）。解讀骨架／剪影／參考線所標示的比例與方向：採用四肢位置、軀幹轉向、重心、支撐點、頭顱相對身體的大小，以及攝影機角度；不要把人偶線條、球形關節、面部十字線或圖中模特的身份特徵畫進成圖。`,
    );
  } else if (poseText && !clothesNoPose) {
    lines.push(`動作（僅文字，沒有姿勢參考圖）：${poseText}`);
  }

  if (charFig) {
    if (clothesNoPose) {
      lines.push(
        `圖 ${charFig} — 要編輯的人物本體。必須完整保留此圖的身份（五官、臉型、髮型髮色、膚色、體型）、原有姿勢、動作、朝向、頭身比例、鏡頭距離與構圖。這不是姿勢遷移：不要讓人物做出新動作，不要把構圖或朝向改掉。`,
      );
    } else {
      lines.push(
        `圖 ${charFig} — 人物身份與畫風參考。只保留五官、臉型、髮型髮色、膚色和體型特徵（體型須再按姿勢圖比例縮放）；不要沿用此圖的構圖、鏡頭距離、頭身比或正面角度。若此圖是近景或大頭特寫，只借用面部與髮型，禁止把大頭構圖帶到成圖。`,
      );
    }
  } else if (characterText) {
    lines.push(`人物（僅文字，沒有人物參考圖）：${characterText}。不要聲稱鎖定了一個已有身份。`);
  }

  if (costumeFig) {
    lines.push(
      `圖 ${costumeFig} — 服飾參考。採用服裝的顏色、版型、層次、材料、圖案、配飾與鞋襪；不要遷移服裝模特的臉、身體和站姿。不要讓圖 1 的人物改成服裝模特的姿勢。`,
    );
  } else if (costumeText) {
    const label = dropsCostumeImage
      ? '穿搭（僅文字；服裝圖因模型最多兩張而未送入）'
      : '穿搭（僅文字，沒有服飾參考圖）';
    lines.push(`${label}：${costumeText}`);
  } else if (dropsCostumeImage) {
    lines.push(
      '服裝：已選服裝圖，但此模型最多兩張參考，本輪圖 2 為姿勢參考，服裝圖沒有送入工作流。不要臆造未送入之服裝圖的細節；若要同時使用姿勢圖與服裝圖，請改選 Qwen-Image-2.1。',
    );
  } else {
    lines.push(
      '服裝：沒有上載或選擇服裝檔，視為不用衣服，不要處理或更換服裝。不要添加新服裝，不要發明一套穿搭。若人物參考可見裸肩、未著可見上衣，或其他原有衣著狀態，必須保持該狀態；若已有衣著，讓原衣著隨新姿勢自然形變。目的是檢查姿勢、頭身比與朝向是否正確，不是展示服裝。',
    );
  }

  lines.push('');

  if (clothesNoPose) {
    lines.push('姿勢約束（必須嚴格遵守）：');
    lines.push('1. 使用人物圖（圖 1）原有姿勢生成，只換衣。');
    lines.push('2. 不要改姿勢、不要發明新動作，不要改變四肢位置、關節彎曲、重心、支撐點、朝向或頭身比例。');
    lines.push('3. 取景、鏡頭距離與構圖必須與圖 1 一致，不要為了展示服裝而改成全身或其他構圖。');
  } else if (poseFig) {
    lines.push('姿勢約束（必須嚴格遵守，優先於人物參考的構圖）：');
    lines.push(
      '1. 頭身比例：以姿勢圖中的骨架或剪影為準，頭顱大小、頸長、四肢與軀幹比例必須與姿勢圖一致。禁止把頭畫得偏大，禁止做成大頭特寫或半身特寫（除非姿勢圖本身就是這種取景）。',
    );
    lines.push(
      '2. 朝向與參考線：跟隨姿勢圖的攝影機角度、臉與身體朝向、視線方向、肩線與髖部旋轉，以及圖上可見的參考線、十字線、地平線或透視線。若姿勢為側面、斜側、背面、俯視或仰視，必須保持該角度，禁止把臉或身體扭回正面。',
    );
    if (angle && angle !== '依姿勢圖參考線自動跟隨') {
      lines.push(`   此姿勢的觀察角度為「${angle}」。臉部、視線、肩膀與髖部都必須是這個角度，不要改成正面。`);
    }
    lines.push('3. 動作：四肢位置、關節彎曲、重心與支撐點與姿勢圖一致。');
    lines.push('4. 取景：採用與姿勢圖相同的鏡頭距離與身體入鏡範圍，完整人物構圖，不要為了臉而裁掉身體。');
  }

  if (charFig) lines.push(`具體人物：${characterText}`);
  if (!clothesNoPose && (poseFig || poseText)) {
    lines.push(`動作：${poseText}${angle && angle !== '依姿勢圖參考線自動跟隨' ? `（觀察角度：${angle}）` : ''}`);
  }
  if (costumeFig || costumeText) {
    lines.push(`穿搭：${costumeText || '依服飾參考採用其版型、顏色、層次與配飾'}`);
  }

  const expressionLine = getExpressionPromptLine(input.expressionId);
  if (expressionLine) lines.push(expressionLine);

  const extra = clean(input.extra);
  if (extra) lines.push(`其他要求：${extra}`);

  if (clothesNoPose) {
    lines.push('構圖與背景：沿用圖 1 原有構圖與背景氛圍，除非上方另有指定。');
  } else {
    lines.push('構圖與背景：採用與姿勢參考適配的完整人物構圖及簡潔背景，除非上方另有指定。');
  }
  if (charFig) {
    lines.push('風格：跟隨人物參考原有畫風。');
  } else {
    lines.push('風格：插畫或寫實以人物描述為準，保持一致。');
  }
  lines.push('');
  if (useCostume && !dropsCostumeImage) {
    lines.push('讓服裝隨身體姿勢自然彎曲並產生合理皺褶。保持透視、肢體遮擋與接觸關係一致。');
  } else if (dropsCostumeImage && costumeText) {
    lines.push('讓服裝隨身體姿勢自然彎曲並產生合理皺褶。保持透視、肢體遮擋與接觸關係一致。');
  } else {
    lines.push('衣著只服務於看清姿勢，隨身體自然彎曲即可。保持透視、肢體遮擋與接觸關係一致。');
  }
  lines.push(
    '只交付一幅人物圖，不製作並排參考圖、拼貼、說明文字、UI 或浮水印。不要加入第二個人，除非姿勢參考本身就是雙人動作且使用者要求保留。',
  );
  return lines.join('\n');
}

export function canGeneratePoseCostume(input: PoseCostumePromptInput): string | null {
  const model = getPoseCostumeModel(input.modelId);
  if (!input.hasCharacterImage && !clean(input.characterText)) {
    return '請上傳人物圖，或用文字描述人物';
  }
  if (model.requiresCharacterImage && !input.hasCharacterImage) {
    return `${model.shortLabel} 需要上傳人物圖，作為要編輯的圖 1`;
  }
  if (model.figureLayout === 'character-edit') {
    if (!input.hasPoseImage && !input.hasCostumeImage) {
      return `${model.shortLabel} 需要圖 2：請上傳或選擇姿勢圖；若要保留人物原有姿勢只換衣，請改上傳服裝圖、不要上傳姿勢圖`;
    }
    return null;
  }
  if (!input.hasPoseImage && !clean(input.poseText)) {
    return '請選擇／上傳姿勢圖，或用文字描述動作';
  }
  return null;
}
