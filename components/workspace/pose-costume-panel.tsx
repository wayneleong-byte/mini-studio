'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Search, X } from 'lucide-react';
import { GenerationControls } from '@/components/workspace/generation-controls';
import { ImageUpload } from '@/components/workspace/image-upload';
import { ParameterControls } from '@/components/workspace/parameter-controls';
import { Separator } from '@/components/ui/separator';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useGeneration } from '@/hooks/use-generation';
import { toast } from '@/hooks/use-toast';
import { comfyuiClient } from '@/lib/comfyui-client';
import {
  POSE_ANGLE_OPTIONS,
  POSE_COSTUME_CFG_HIGH,
  buildPoseCostumePrompt,
  canGeneratePoseCostume,
  getPoseAngleLabel,
  getPoseCostumeCfgAdvice,
  hasCostumeReference,
  type PoseAngleOptionId,
} from '@/lib/pose-costume-prompt';
import {
  DEFAULT_POSE_COSTUME_MODEL_ID,
  POSE_COSTUME_MODELS,
  collectPoseCostumeRefImagesForModel,
  getPoseCostumeModel,
  planPoseCostumeRefImages,
} from '@/lib/pose-costume-models';
import { DEFAULT_EXPRESSION_ID, EXPRESSION_CATEGORIES, getExpression } from '@/lib/pose-costume-expressions';
import { getImageModelFamily } from '@/lib/image-models';
import { useGenerationStore } from '@/stores/generation-store';
import { useSettingsStore } from '@/stores/settings-store';
import type { PoseCostumeGroup, PoseCostumeKind, PoseCostumeVariant } from '@/lib/pose-costume-types';
import type { MediaItem } from '@/types/workflow';

interface SlotState {
  comfyName?: string;
  previewUrl?: string;
  libraryId?: string;
  libraryLabel?: string;
  angle?: string;
  angleLabel?: string;
  text: string;
}

const EMPTY_SLOT: SlotState = { text: '' };

interface CatalogResponse {
  ok: boolean;
  error?: string;
  total?: number;
  groups?: PoseCostumeGroup[];
}

async function ensureInputRef(
  item: MediaItem,
  host: string,
  authHeader?: string,
): Promise<{ ok: true; name: string } | { ok: false; message: string }> {
  if (item.type === 'input' && !item.subfolder) return { ok: true, name: item.filename };
  try {
    const res = await fetch(item.url);
    if (!res.ok) throw new Error(`無法讀取來源圖片（HTTP ${res.status}）`);
    const blob = await res.blob();
    const file = new File([blob], item.filename, { type: blob.type || 'image/png' });
    const r = await comfyuiClient.uploadImage(file, host, authHeader);
    return r.ok ? { ok: true, name: r.data.name } : { ok: false, message: r.error.message };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : '圖片轉換失敗' };
  }
}

function LibraryPicker({
  kind,
  selectedId,
  onPick,
}: {
  kind: PoseCostumeKind;
  selectedId?: string;
  onPick: (group: PoseCostumeGroup, variant: PoseCostumeVariant) => void;
}) {
  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [groups, setGroups] = useState<PoseCostumeGroup[]>([]);
  const [total, setTotal] = useState(0);
  const [openKey, setOpenKey] = useState<string | null>(null);

  useEffect(() => {
    const t = window.setTimeout(() => setDebounced(query.trim()), 200);
    return () => window.clearTimeout(t);
  }, [query]);

  useEffect(() => {
    if (!debounced) {
      setGroups([]);
      setTotal(0);
      setError(null);
      return;
    }
    const ac = new AbortController();
    setLoading(true);
    fetch(`/api/pose-costume/catalog?kind=${kind}&q=${encodeURIComponent(debounced)}&limit=24`, { signal: ac.signal })
      .then(async (res) => {
        const data = (await res.json()) as CatalogResponse;
        if (!data.ok) throw new Error(data.error || '搜尋失敗');
        setGroups(data.groups || []);
        setTotal(data.total || 0);
        setError(null);
        setOpenKey((data.groups && data.groups.length === 1 && data.groups[0].key) || null);
      })
      .catch((e: Error) => {
        if (e.name === 'AbortError') return;
        setError(e.message);
        setGroups([]);
      })
      .finally(() => setLoading(false));
    return () => ac.abort();
  }, [debounced, kind]);

  return (
    <div className="space-y-2">
      <div className="relative">
        <Search className="pointer-events-none absolute left-2 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={kind === 'pose' ? '編號或關鍵詞，例如 P047、側坐' : '編號或關鍵詞，例如 SPR-0050、開衫'}
          className="pl-7"
        />
      </div>
      {!debounced && (
        <p className="text-xs text-muted-foreground">從本機 Open Pose &amp; Costume 庫選圖，不會向外下載。</p>
      )}
      {loading && <p className="text-xs text-muted-foreground">搜尋中…</p>}
      {error && <p className="text-xs text-destructive">{error}</p>}
      {debounced && !loading && !error && (
        <p className="text-xs text-muted-foreground">
          {total === 0 ? '沒有符合的本機參考' : `找到 ${total} 組，顯示前 ${groups.length} 組`}
        </p>
      )}
      <div className="grid grid-cols-3 gap-1.5">
        {groups.map((group) => {
          const preferred =
            group.variants.find((v) => v.id === selectedId) ||
            group.variants.find((v) => v.angle === 'front') ||
            group.variants[0];
          const active = group.variants.some((v) => v.id === selectedId);
          return (
            <div key={group.key} className="space-y-1">
              <button
                type="button"
                onClick={() => {
                  setOpenKey(group.key);
                  if (preferred) onPick(group, preferred);
                }}
                className={`overflow-hidden rounded-md border text-left ${active ? 'ring-2 ring-primary' : 'hover:border-foreground/40'}`}
                title={`${group.code} ${group.title}`}
              >
                {preferred && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={preferred.coverUrl} alt={group.title} className="aspect-[3/4] w-full object-cover bg-muted" />
                )}
                <div className="px-1.5 py-1">
                  <div className="truncate font-mono text-[10px]">{group.code}</div>
                  <div className="line-clamp-2 text-[10px] leading-snug text-muted-foreground">{group.title}</div>
                </div>
              </button>
              {openKey === group.key && group.variants.length > 1 && (
                <div className="flex flex-wrap gap-0.5">
                  {group.variants.map((variant) => (
                    <button
                      key={variant.id}
                      type="button"
                      onClick={() => onPick(group, variant)}
                      className={`rounded border px-1 py-0.5 text-[10px] ${variant.id === selectedId ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'}`}
                    >
                      {variant.angleLabel}
                    </button>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function ExpressionPicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (id: string) => void;
}) {
  const selected = getExpression(value);
  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between gap-2">
        <Label>人物表情</Label>
        <span className="text-[11px] text-muted-foreground">已選：{selected.label}</span>
      </div>
      <p className="text-xs text-muted-foreground">
        選中後會自動寫入下方融合提示詞。預設為「跟隨原圖／中性」，不會強迫誇張表情。
      </p>
      <div className="max-h-64 space-y-2 overflow-y-auto rounded-md border p-2">
        {EXPRESSION_CATEGORIES.map((category) => (
          <div key={category.id} className="space-y-1">
            <div className="text-[11px] font-medium text-muted-foreground">{category.label}</div>
            <div className="flex flex-wrap gap-1">
              {category.options.map((option) => {
                const active = option.id === value;
                return (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => onChange(option.id)}
                    className={`rounded-md border px-1.5 py-0.5 text-[11px] ${
                      active ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function PoseCostumePanel({ onInterrupt }: { onInterrupt: () => void }) {
  const { comfyuiHost, authHeader } = useSettingsStore();
  const params = useGenerationStore((s) => s.params);
  const updateParams = useGenerationStore((s) => s.updateParams);
  const { submit } = useGeneration();
  const [character, setCharacter] = useState<SlotState>(EMPTY_SLOT);
  const [pose, setPose] = useState<SlotState>(EMPTY_SLOT);
  const [costume, setCostume] = useState<SlotState>(EMPTY_SLOT);
  const [extra, setExtra] = useState('');
  const [expressionId, setExpressionId] = useState(DEFAULT_EXPRESSION_ID);
  const [poseAngleMode, setPoseAngleMode] = useState<PoseAngleOptionId>('auto');
  const [promptEdited, setPromptEdited] = useState(false);
  const [staging, setStaging] = useState(false);

  useEffect(() => {
    const family = getImageModelFamily('qwen-image-2.1');
    const preset = family.editRecommended ?? family.recommended;
    updateParams({
      imageModelId: family.id,
      steps: preset.steps,
      cfg: preset.cfg,
      width: params.width === 1024 && params.height === 1024 ? 768 : params.width,
      height: params.width === 1024 && params.height === 1024 ? 1024 : params.height,
    });
    // 只在進入此模式時套用預設模型、CFG 2、25 步與直式構圖
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const resolvedPoseAngleLabel = useMemo(() => {
    if (poseAngleMode !== 'auto') return getPoseAngleLabel(poseAngleMode);
    return pose.angleLabel;
  }, [poseAngleMode, pose.angleLabel]);

  const selectedModelId = params.imageModelId && POSE_COSTUME_MODELS.some((m) => m.id === params.imageModelId)
    ? params.imageModelId
    : DEFAULT_POSE_COSTUME_MODEL_ID;
  const selectedModel = getPoseCostumeModel(selectedModelId);

  const promptInput = useMemo(
    () => ({
      hasCharacterImage: Boolean(character.comfyName),
      hasPoseImage: Boolean(pose.comfyName),
      hasCostumeImage: Boolean(costume.comfyName),
      characterText: character.text,
      poseText: pose.text,
      costumeText: costume.text,
      extra,
      poseAngleLabel: resolvedPoseAngleLabel,
      expressionId,
      figureLayout: selectedModel.figureLayout,
      modelId: selectedModel.id,
    }),
    [character, pose, costume, extra, resolvedPoseAngleLabel, expressionId, selectedModel.figureLayout, selectedModel.id],
  );

  const autoPrompt = useMemo(() => buildPoseCostumePrompt(promptInput), [promptInput]);
  const formError = canGeneratePoseCostume(promptInput);
  const noCostume = !hasCostumeReference(promptInput);
  const cfgAdvice = getPoseCostumeCfgAdvice(params.cfg, selectedModel.id);
  const refPlan = useMemo(
    () =>
      planPoseCostumeRefImages(selectedModel.id, {
        poseName: pose.comfyName,
        characterName: character.comfyName,
        costumeName: costume.comfyName,
      }),
    [selectedModel.id, pose.comfyName, character.comfyName, costume.comfyName],
  );

  useEffect(() => {
    if (!promptEdited) updateParams({ prompt: autoPrompt });
  }, [autoPrompt, promptEdited, updateParams]);

  const uploadToComfy = async (file: File) => {
    const r = await comfyuiClient.uploadImage(file, comfyuiHost, authHeader);
    if (!r.ok) throw new Error(r.error.message);
    return r.data.name;
  };

  const pickLibrary = async (
    setter: (value: SlotState | ((prev: SlotState) => SlotState)) => void,
    kind: PoseCostumeKind,
    group: PoseCostumeGroup,
    variant: PoseCostumeVariant,
  ) => {
    setStaging(true);
    try {
      const res = await fetch('/api/pose-costume/stage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind, id: variant.id }),
      });
      const data = await res.json();
      if (!data.ok) throw new Error(data.error || '無法載入本機參考原圖');
      const label = [data.code || group.code, group.title, data.angleLabel || variant.angleLabel]
        .filter(Boolean)
        .join(' · ');
      setter((prev) => ({
        ...prev,
        comfyName: data.name,
        previewUrl: variant.coverUrl,
        libraryId: variant.id,
        libraryLabel: label,
        angle: variant.angle,
        angleLabel: variant.angleLabel,
        text: prev.text || `${group.code} ${group.title}（${group.series}／${variant.angleLabel}）`,
      }));
    } catch (e) {
      toast({ variant: 'destructive', title: '選取本機參考失敗', description: e instanceof Error ? e.message : String(e) });
    } finally {
      setStaging(false);
    }
  };

  const handleGallery = async (
    setter: (value: SlotState | ((prev: SlotState) => SlotState)) => void,
    item: MediaItem,
  ) => {
    if (item.kind !== 'image') return;
    const r = await ensureInputRef(item, comfyuiHost, authHeader);
    if (!r.ok) {
      toast({ variant: 'destructive', title: '選取失敗', description: r.message });
      return;
    }
    setter((prev) => ({
      ...prev,
      comfyName: r.name,
      previewUrl: item.url,
      libraryId: undefined,
      libraryLabel: item.filename,
      angle: undefined,
      angleLabel: undefined,
    }));
  };

  const onGenerate = useCallback(async () => {
    const blocked = canGeneratePoseCostume(promptInput);
    if (blocked) {
      toast({ variant: 'destructive', title: '還差參考', description: blocked });
      return;
    }
    const refs = collectPoseCostumeRefImagesForModel(selectedModel.id, {
      poseName: pose.comfyName,
      characterName: character.comfyName,
      costumeName: costume.comfyName,
    });
    const prompt = promptEdited ? params.prompt : autoPrompt;
    if (!selectedModel.usesFixedSampler && params.cfg >= POSE_COSTUME_CFG_HIGH) {
      toast({
        title: 'CFG 偏高，已照你設定送出',
        description: `此模型建議 CFG ${selectedModel.recommended.cfg}。CFG ${params.cfg} 容易放大臉部、頭身比失控，並較不跟隨姿勢圖。若結果不理想，請改回建議值再試。`,
      });
    }
    if (refPlan.warning) {
      toast({
        title: '此模型最多兩張參考',
        description: refPlan.warning,
      });
    }
    updateParams({
      prompt,
      refImages: refs,
      imageModelId: selectedModel.id,
    });
    await submit({
      prompt,
      refImages: refs,
      imageModelId: selectedModel.id,
    });
  }, [
    autoPrompt,
    character.comfyName,
    costume.comfyName,
    params.cfg,
    params.prompt,
    pose.comfyName,
    promptEdited,
    promptInput,
    refPlan.warning,
    selectedModel,
    submit,
    updateParams,
  ]);

  const clearSlotImage = (setter: (value: SlotState | ((prev: SlotState) => SlotState)) => void) => {
    setter((prev) => ({
      ...prev,
      comfyName: undefined,
      previewUrl: undefined,
      libraryId: undefined,
      libraryLabel: undefined,
      angle: undefined,
      angleLabel: undefined,
    }));
  };

  const renderSlot = (
    title: string,
    hint: string,
    slot: SlotState,
    setter: (value: SlotState | ((prev: SlotState) => SlotState)) => void,
    kind?: PoseCostumeKind,
    placeholder?: string,
  ) => (
    <div className="space-y-2">
      <div>
        <div className="text-sm font-medium">{title}</div>
        <p className="text-xs text-muted-foreground">{hint}</p>
      </div>
      <ImageUpload
        label={`上傳${title}`}
        value={slot.comfyName ?? null}
        onChange={(data) => {
          if (!data) clearSlotImage(setter);
        }}
        onUpload={async (file) => {
          const name = await uploadToComfy(file);
          setter((prev) => ({
            ...prev,
            comfyName: name,
            previewUrl: undefined,
            libraryId: undefined,
            libraryLabel: file.name,
            angle: undefined,
            angleLabel: undefined,
          }));
          return name;
        }}
        onGalleryDrop={(item) => handleGallery(setter, item)}
      />
      {slot.libraryId && (
        <div className="flex items-start justify-between gap-2 rounded-md border px-2 py-1.5 text-xs">
          <span className="text-muted-foreground">已選本機庫：{slot.libraryLabel}</span>
          <button
            type="button"
            className="shrink-0 text-muted-foreground hover:text-foreground"
            onClick={() => clearSlotImage(setter)}
            title="清除"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
      {kind && (
        <LibraryPicker
          kind={kind}
          selectedId={slot.libraryId}
          onPick={(group, variant) => pickLibrary(setter, kind, group, variant)}
        />
      )}
      <Textarea
        value={slot.text}
        onChange={(e) => setter((prev) => ({ ...prev, text: e.target.value }))}
        placeholder={placeholder}
        rows={kind ? 2 : 3}
      />
    </div>
  );

  return (
    <div className="space-y-5">
      <p className="text-xs text-muted-foreground">
        {selectedModel.figureLayout === 'character-edit'
          ? '此模型圖 1＝人物（要編輯）。有姿勢圖時，圖 2＝姿勢參考；沒有姿勢圖但有服裝圖時，圖 2＝服裝參考，並保留人物原有姿勢與朝向，只換衣。最多兩張。若人物、姿勢、服裝三張都在，服裝圖不會送入，請改選 Qwen-Image-2.1 或先移除其中一張。輸出單幅人物圖而不是拼貼。'
          : '人物圖決定身份與畫風，姿勢圖決定動作、頭身比例與朝向。服飾可選：沒有上傳或選擇服裝時，視為不用衣服，用來檢查姿勢是否正確表達（保留人物原有衣著或裸肩狀態，不發明一套穿搭）。可在下方選擇本機模型。輸出單幅人物圖而不是拼貼。'}
      </p>
      <div className="space-y-1.5">
        <Label>模型選擇</Label>
        <div className="flex flex-wrap gap-1">
          {POSE_COSTUME_MODELS.map((option) => {
            const active = selectedModel.id === option.id;
            return (
              <button
                key={option.id}
                type="button"
                onClick={() => {
                  if (params.imageModelId === option.id) return;
                  updateParams({ imageModelId: option.id });
                  setPromptEdited(false);
                }}
                className={`rounded-md border px-2 py-1 text-xs ${
                  active ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {option.shortLabel}
              </button>
            );
          })}
        </div>
        <p className="text-xs text-muted-foreground">{selectedModel.description}</p>
        <p className="text-xs text-muted-foreground">{selectedModel.samplerNote}</p>
        {(params.steps !== selectedModel.recommended.steps || params.cfg !== selectedModel.recommended.cfg) &&
          !selectedModel.usesFixedSampler && (
          <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>
              目前 {params.steps} 步、CFG {params.cfg}。建議 {selectedModel.recommended.steps} 步、CFG {selectedModel.recommended.cfg}。切換模型時不會自動改你已設的數值。
            </span>
            <button
              type="button"
              className="shrink-0 underline"
              onClick={() =>
                updateParams({
                  steps: selectedModel.recommended.steps,
                  cfg: selectedModel.recommended.cfg,
                })
              }
            >
              套用建議值
            </button>
          </div>
        )}
        {refPlan.warning && (
          <p className="text-xs text-amber-700 dark:text-amber-400">{refPlan.warning}</p>
        )}
        {refPlan.clothesNoPose && (
          <p className="text-xs text-muted-foreground">
            沒有姿勢圖：將以圖 1＝人物、圖 2＝服裝送入 {selectedModel.shortLabel}，保留人物原有姿勢、身份與朝向，只換衣，不會發明新動作。
          </p>
        )}
      </div>
      {renderSlot(
        '人物',
        selectedModel.figureLayout === 'character-edit'
          ? '此模型的圖 1（要編輯），必須上傳人物圖。有姿勢圖時只借用身份，構圖改跟姿勢圖；沒有姿勢圖、改上傳服裝圖時，會保留此圖原有姿勢、朝向與構圖，只換衣。'
          : '可上傳照片或只填文字描述。文字人物不會鎖定已有身份。人物圖若是近景或正面特寫，只借用五官與髮型，構圖與頭身比改跟姿勢圖。',
        character,
        setCharacter,
        undefined,
        '例如：黑色短髮的成年女性，插畫風格，保留自然五官',
      )}
      <Separator />
      {renderSlot(
        '姿勢',
        selectedModel.figureLayout === 'character-edit'
          ? '有姿勢圖時作為此模型的圖 2。可不上傳；若不上傳並改上傳服裝圖，將保留人物原有姿勢只換衣。若已上傳姿勢圖，成圖必須跟隨其頭身比例、參考線與朝向。'
          : '可上傳姿勢圖，或按本機庫編號／關鍵詞選圖（如 P047）。成圖必須跟隨姿勢圖的頭身比例、參考線與朝向，不要把人物強制正面或放大頭部。',
        pose,
        setPose,
        'pose',
        '例如：側坐、單臂上舉，側面視角',
      )}
      <div className="space-y-1.5">
        <Label>姿勢觀察角度</Label>
        <div className="flex flex-wrap gap-1">
          {POSE_ANGLE_OPTIONS.map((option) => {
            const active = poseAngleMode === option.id;
            return (
              <button
                key={option.id}
                type="button"
                onClick={() => {
                  setPoseAngleMode(option.id);
                  setPromptEdited(false);
                }}
                className={`rounded-md border px-1.5 py-0.5 text-[11px] ${
                  active ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {option.label}
              </button>
            );
          })}
        </div>
        <p className="text-xs text-muted-foreground">
          {poseAngleMode === 'auto'
            ? pose.angleLabel
              ? `目前跟本機庫標示：${pose.angleLabel}。也會要求模型解讀姿勢圖上的參考線。`
              : '未指定具體角度時，完全跟姿勢圖上的參考線、肩線與視線。'
            : `已指定觀察角度：${getPoseAngleLabel(poseAngleMode)}，會寫進提示詞。`}
        </p>
      </div>
      <Separator />
      {renderSlot(
        '服飾（可選）',
        selectedModel.figureLayout === 'character-edit'
          ? '沒有姿勢圖時，服裝圖會作為圖 2 送入，並保留人物原有姿勢只換衣。若已有姿勢圖，服裝圖無法作為第三張送入，請改選 Qwen-Image-2.1 或先移除姿勢圖。'
          : '可不上傳。沒有服裝檔、也沒有填寫穿搭說明時，視為不用衣服，生成結果用來核對姿勢是否跟參考姿勢圖一致。若要換裝，再上傳服裝圖或按本機庫編號／關鍵詞選圖（如 SPR-0050）。',
        costume,
        setCostume,
        'costume',
        '可留空。留空表示不用服裝參考，用來檢查姿勢。也可寫例如：米色開衫、白色長褲、米白襪',
      )}
      {noCostume && (
        <p className="rounded-md border border-dashed px-2 py-1.5 text-xs text-muted-foreground">
          目前沒有服裝參考：將按「不用衣服／檢查姿勢」路徑生成，不會套用預設服裝。
        </p>
      )}
      <ExpressionPicker
        value={expressionId}
        onChange={(id) => {
          setExpressionId(id);
          setPromptEdited(false);
        }}
      />
      <div className="space-y-1.5">
        <Label>其他要求（可選）</Label>
        <Textarea value={extra} onChange={(e) => setExtra(e.target.value)} placeholder="背景、畫幅、風格或其他限制" rows={2} />
      </div>
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <Label>融合提示詞</Label>
          <button
            type="button"
            className="text-xs text-muted-foreground hover:text-foreground"
            onClick={() => {
              setPromptEdited(false);
              updateParams({ prompt: autoPrompt });
            }}
          >
            依目前參考重寫
          </button>
        </div>
        <Textarea
          value={params.prompt}
          onChange={(e) => {
            setPromptEdited(true);
            updateParams({ prompt: e.target.value });
          }}
          rows={10}
          className="font-mono text-xs"
        />
      </div>
      <ParameterControls />
      <div
        className={`rounded-md border px-2 py-1.5 text-xs ${
          cfgAdvice.level === 'high'
            ? 'border-destructive/50 text-destructive'
            : cfgAdvice.level === 'soft'
              ? 'border-amber-500/50 text-amber-700 dark:text-amber-400'
              : 'text-muted-foreground'
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <p>{cfgAdvice.message}</p>
          {cfgAdvice.level !== 'ok' && (
            <button
              type="button"
              className="shrink-0 underline"
              onClick={() => updateParams({ cfg: selectedModel.recommended.cfg })}
            >
              恢復 CFG {selectedModel.recommended.cfg}
            </button>
          )}
        </div>
      </div>
      {staging && <p className="text-xs text-muted-foreground">正在把本機參考複製到 Comfy 輸入目錄…</p>}
      {formError && <p className="text-xs text-muted-foreground">{formError}</p>}
      <GenerationControls
        onGenerate={onGenerate}
        onInterrupt={onInterrupt}
        disabled={Boolean(formError) || staging}
        label="生成融合圖"
      />
    </div>
  );
}
