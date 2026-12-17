export interface PoseCostumeExpression {
  id: string;
  label: string;
  /** 寫進最終提示詞的句子。預設項會使用溫和的中性／跟隨原圖說明。 */
  prompt: string;
}

export interface PoseCostumeExpressionCategory {
  id: string;
  label: string;
  options: PoseCostumeExpression[];
}

export const DEFAULT_EXPRESSION_ID = 'follow_source';

export const EXPRESSION_CATEGORIES: PoseCostumeExpressionCategory[] = [
  {
    id: 'default',
    label: '預設',
    options: [
      {
        id: 'follow_source',
        label: '跟隨原圖／中性',
        prompt: '表情：保持中性或跟隨人物參考原有表情，不要自行換成誇張情緒。',
      },
      {
        id: 'neutral',
        label: '無表情',
        prompt: '表情：無表情、中性面容，嘴巴自然閉合，雙眼平視，不要微笑或誇張情緒。',
      },
    ],
  },
  {
    id: 'smile',
    label: '笑容',
    options: [
      { id: 'slight_smile', label: '淺笑', prompt: '表情：淺淺微笑，嘴角微微上揚，表情自然克制。' },
      { id: 'smile', label: '微笑', prompt: '表情：微笑，親切自然，不要誇張裂嘴。' },
      { id: 'soft_smile', label: '溫柔笑', prompt: '表情：溫柔的微笑，眼神柔和。' },
      { id: 'warm_smile', label: '溫暖笑', prompt: '表情：溫暖的笑容，眼裡帶笑。' },
      { id: 'polite_smile', label: '禮貌淺笑', prompt: '表情：禮貌而克制的淺笑。' },
      { id: 'bright_smile', label: '開朗笑', prompt: '表情：開朗明亮的笑容。' },
      { id: 'grin', label: '露齒笑', prompt: '表情：開心地露齒微笑。' },
      { id: 'laugh', label: '大笑', prompt: '表情：大笑，嘴巴張開，情緒明顯但五官仍要像同一個人。' },
      { id: 'suppressed_laugh', label: '憋笑', prompt: '表情：強忍笑意、憋笑，嘴角緊繃卻藏不住笑。' },
      { id: 'wry_smile', label: '苦笑', prompt: '表情：苦笑，帶一點無奈。' },
      { id: 'smirk', label: '壞笑／得意', prompt: '表情：一邊嘴角上揚的壞笑或得意笑。' },
    ],
  },
  {
    id: 'negative',
    label: '負面',
    options: [
      { id: 'slight_frown', label: '微皺眉', prompt: '表情：輕輕皺眉，情緒含蓄。' },
      { id: 'frown', label: '皺眉', prompt: '表情：皺眉，略顯不悅或認真。' },
      { id: 'annoyed', label: '不悅', prompt: '表情：明顯不悅，嘴角下壓。' },
      { id: 'angry', label: '生氣', prompt: '表情：生氣，眉頭緊鎖，眼神銳利。' },
      { id: 'furious', label: '憤怒', prompt: '表情：憤怒，情緒強烈，但五官仍要像同一個人，不要變形。' },
      { id: 'disgusted', label: '厭惡', prompt: '表情：厭惡，略皺鼻、嘴角下撇。' },
      { id: 'disdain', label: '嫌棄／不屑', prompt: '表情：嫌棄或不屑，眼神冷淡。' },
      { id: 'sad', label: '悲傷', prompt: '表情：悲傷，眼神低垂，嘴角下壓。' },
      { id: 'heartbroken', label: '哀傷', prompt: '表情：哀傷而沉重。' },
      { id: 'teary', label: '眼眶含淚', prompt: '表情：眼眶含淚，還沒有大哭，情緒壓抑。' },
      { id: 'crying', label: '哭泣', prompt: '表情：正在哭泣，有淚水，五官仍要像同一個人。' },
      { id: 'gritted', label: '咬牙', prompt: '表情：咬緊牙關，隱忍或憤怒。' },
      { id: 'pouting_sad', label: '委屈', prompt: '表情：委屈，微微噘嘴，眼神可憐。' },
    ],
  },
  {
    id: 'surprise',
    label: '驚疑',
    options: [
      { id: 'puzzled', label: '輕微疑惑', prompt: '表情：輕微疑惑，微微歪頭或輕皺眉。' },
      { id: 'confused', label: '困惑', prompt: '表情：困惑，眉心微皺，眼神不解。' },
      { id: 'curious', label: '好奇', prompt: '表情：好奇，眼睛稍微睜大，注意力集中。' },
      { id: 'surprised', label: '驚訝', prompt: '表情：驚訝，眼睛睜大，嘴巴微張。' },
      { id: 'shocked', label: '震驚', prompt: '表情：震驚，眼睛大睜，嘴巴張開。' },
      { id: 'scared', label: '害怕', prompt: '表情：害怕，眼神緊張，眉頭上揚。' },
      { id: 'alert', label: '警惕', prompt: '表情：警惕，目光銳利，神情緊繃。' },
      { id: 'panicked', label: '慌張', prompt: '表情：慌張，眼神游移，呼吸急促的神態。' },
    ],
  },
  {
    id: 'mood',
    label: '神態',
    options: [
      { id: 'shy', label: '害羞', prompt: '表情：害羞，視線略避開，神情局促。' },
      { id: 'blushing', label: '臉紅', prompt: '表情：臉頰泛紅，帶一點羞澀或羞赧。' },
      { id: 'bashful', label: '靦腆', prompt: '表情：靦腆、內向的淺淡表情。' },
      { id: 'spoiled', label: '撒嬌', prompt: '表情：撒嬌，眼神軟，嘴角微翹。' },
      { id: 'pleading', label: '請求', prompt: '表情：請求或懇求，眼神認真而柔軟。' },
      { id: 'thinking', label: '思考', prompt: '表情：正在思考，目光微微出焦或看向一側。' },
      { id: 'blank', label: '出神', prompt: '表情：出神、發呆，目光放空。' },
      { id: 'sleepy', label: '困倦', prompt: '表情：困倦，眼皮沉重，神情懶散。' },
      { id: 'serious', label: '嚴肅', prompt: '表情：嚴肅認真，不笑。' },
      { id: 'calm', label: '冷靜', prompt: '表情：冷靜沉著，情緒平穩。' },
      { id: 'cold', label: '冷漠', prompt: '表情：冷漠，眼神疏離，面部放鬆但不親切。' },
      { id: 'confident', label: '自信', prompt: '表情：自信從容，眼神安定。' },
      { id: 'focused', label: '專注', prompt: '表情：專注，目光集中，神情投入。' },
    ],
  },
  {
    id: 'detail',
    label: '口眼細節',
    options: [
      { id: 'lips_pressed', label: '抿嘴', prompt: '表情：抿緊嘴唇，神情克制。' },
      { id: 'pout', label: '噘嘴', prompt: '表情：輕輕噘嘴。' },
      { id: 'bite_lip', label: '咬唇', prompt: '表情：輕咬下唇。' },
      { id: 'mouth_slightly_open', label: '微張嘴', prompt: '表情：嘴巴微微張開，其他表情保持自然。' },
      { id: 'mouth_open', label: '張嘴', prompt: '表情：嘴巴張開，像在說話或換氣，不要變成怪異扭曲。' },
      { id: 'tongue_out', label: '吐舌', prompt: '表情：輕輕吐舌，俏皮但不誇張。' },
      { id: 'wink', label: '單眨眼', prompt: '表情：單眼眨眼，另一隻眼睛睜開，神情俏皮。' },
      { id: 'blink', label: '眨眼', prompt: '表情：雙眼正在眨眼，眼瞼半合。' },
      { id: 'eyes_closed', label: '閉眼', prompt: '表情：雙眼閉合，面部放鬆。' },
      { id: 'squint', label: '瞇眼', prompt: '表情：瞇起眼睛，像在笑或在強光下。' },
      { id: 'raised_brow', label: '揚眉', prompt: '表情：單側或雙側揚眉，帶詢問或強調。' },
      { id: 'wink_smile', label: '眨眼微笑', prompt: '表情：一邊眨眼一邊微笑。' },
    ],
  },
];

export const EXPRESSION_BY_ID: Record<string, PoseCostumeExpression> = Object.fromEntries(
  EXPRESSION_CATEGORIES.flatMap((category) => category.options.map((option) => [option.id, option])),
);

export function getExpression(id?: string | null): PoseCostumeExpression {
  return EXPRESSION_BY_ID[id || DEFAULT_EXPRESSION_ID] || EXPRESSION_BY_ID[DEFAULT_EXPRESSION_ID];
}

export function getExpressionPromptLine(id?: string | null): string {
  return getExpression(id).prompt;
}

export function countExpressions(): number {
  return Object.keys(EXPRESSION_BY_ID).length;
}
