'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Dices } from 'lucide-react';
import { WorkflowUpload } from '@/components/workflow/workflow-upload';
import { WorkflowParams } from '@/components/workflow/workflow-params';
import { WorkflowEditor } from '@/components/workflow/workflow-editor';
import { GenerationControls } from '@/components/workspace/generation-controls';
import { ImageUpload } from '@/components/workspace/image-upload';
import { Separator } from '@/components/ui/separator';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useGeneration } from '@/hooks/use-generation';
import { toast } from '@/hooks/use-toast';
import { comfyuiClient } from '@/lib/comfyui-client';
import {
  applyEnhance,
  currentImageName,
  finalizeCustomWorkflow,
  isJunkParam,
  overlayHistoryValues,
  syncAspectStringFormat,
  validateRequiredImages,
  PH3_ASPECT_RATIOS,
  type CustomWorkflowProfile,
} from '@/lib/custom-workflow-ui';
import { overlaySavedImages, saveImageValue } from '@/lib/custom-workflow-values';
import { getLocalWorkflowLabel, getModeMeta } from '@/lib/modes';
import { parseWorkflow, type ParsedWorkflow } from '@/lib/workflow-parser';
import { listLocalWorkflows, fetchLocalWorkflow, type LocalWorkflowList } from '@/lib/studio-client';
import { useGenerationStore } from '@/stores/generation-store';
import { useSettingsStore } from '@/stores/settings-store';
import type { MediaItem } from '@/types/workflow';
import type { WorkflowNode } from '@/types/comfyui';

function fileLabel(groupId: string, groupLabel: string, rel: string, rawLabel: string): string {
  const named = getLocalWorkflowLabel(`${groupId}::${rel}`);
  if (named) return named;
  return `${groupLabel}／${rawLabel}`;
}

function randomSeed() {
  return Math.floor(Math.random() * 1_000_000_000);
}

function aspectOptions(current: unknown): string[] {
  const cur = String(current || '').trim();
  const list = [...PH3_ASPECT_RATIOS];
  if (cur && !list.includes(cur)) list.unshift(cur);
  return list;
}

export function CustomWorkflowPanel() {
  const [parsed, setParsed] = useState<ParsedWorkflow | null>(null);
  const [profile, setProfile] = useState<CustomWorkflowProfile | null>(null);
  const [values, setValues] = useState<Record<string, unknown>>({});
  const [workflow, setWorkflow] = useState<Record<string, WorkflowNode> | null>(null);
  const [catalog, setCatalog] = useState<LocalWorkflowList | null>(null);
  const [selected, setSelected] = useState<string>('');
  const [loadingList, setLoadingList] = useState(false);
  const [loadingFile, setLoadingFile] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const updateParams = useGenerationStore((s) => s.updateParams);
  const historyApplyId = useGenerationStore((s) => s.params.historyApplyId);
  const sidebarWorkflowId = useSettingsStore((s) => s.localWorkflowId);
  const { comfyuiHost, authHeader } = useSettingsStore();
  const { submit, interrupt } = useGeneration();
  const sidebarMeta = getModeMeta('custom', sidebarWorkflowId);

  useEffect(() => {
    let cancelled = false;
    setLoadingList(true);
    listLocalWorkflows()
      .then((data) => {
        if (!cancelled) setCatalog(data);
      })
      .catch((e: Error) => {
        if (!cancelled) toast({ variant: 'destructive', title: '無法列出本機工作流', description: e.message });
      })
      .finally(() => {
        if (!cancelled) setLoadingList(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const applyParsed = useCallback((p: ParsedWorkflow, token?: string, opts?: { silent?: boolean }) => {
    const enhanced = applyEnhance(p, token);
    setParsed({ ...p, workflow: enhanced.workflow, params: enhanced.params });
    setWorkflow(enhanced.workflow);
    setProfile(enhanced.profile);
    const initial: Record<string, unknown> = {};
    enhanced.params.forEach((param) => {
      initial[param.key] = param.value;
    });
    const store = useGenerationStore.getState().params;
    const withHistory =
      store.historyApplyId && store.localWorkflowId === token
        ? overlayHistoryValues(initial, enhanced.profile, store)
        : initial;
    const withSaved = overlaySavedImages(withHistory, enhanced.profile, token);
    setValues(withSaved);
    const prompt =
      (enhanced.profile.promptKey && String(withSaved[enhanced.profile.promptKey] ?? '')) || store.prompt || '';
    updateParams({
      prompt,
      localWorkflowId: token,
      historyApplyId: undefined,
    });
    setFormError(null);
    if (!opts?.silent) {
      toast({ title: '工作流已載入', description: enhanced.profile.help });
    }
  }, [updateParams]);

  const handleLoad = useCallback((p: ParsedWorkflow) => {
    applyParsed(p, selected || sidebarWorkflowId);
  }, [applyParsed, selected, sidebarWorkflowId]);

  const handlePick = useCallback(async (token: string, opts?: { silent?: boolean }) => {
    setSelected(token);
    const [group, ...rest] = token.split('::');
    const file = rest.join('::');
    if (!group || !file) return;
    setLoadingFile(true);
    try {
      const api = await fetchLocalWorkflow(group, file);
      const parsedWf = parseWorkflow(api);
      if (!parsedWf) throw new Error('無法解析工作流');
      applyParsed(parsedWf, token, opts);
    } catch (e) {
      toast({ variant: 'destructive', title: '載入本機工作流失敗', description: e instanceof Error ? e.message : String(e) });
    } finally {
      setLoadingFile(false);
    }
  }, [applyParsed]);

  useEffect(() => {
    if (!sidebarWorkflowId || loadingList) return;
    if (sidebarWorkflowId === selected) return;
    void handlePick(sidebarWorkflowId, { silent: true });
  }, [sidebarWorkflowId, loadingList, selected, handlePick]);

  useEffect(() => {
    if (!historyApplyId || !profile || !workflow) return;
    const store = useGenerationStore.getState().params;
    if (store.localWorkflowId && store.localWorkflowId !== selected) return;
    setValues((prev) => overlayHistoryValues(prev, profile, store));
    if (profile.promptKey && store.prompt) {
      // keep store prompt
    }
    updateParams({ historyApplyId: undefined });
  }, [historyApplyId, profile, workflow, selected, updateParams]);

  const handleChange = (key: string, value: unknown) => {
    setValues((prev) => {
      let next = { ...prev, [key]: value };
      if (workflow && profile?.aspectKey === key) {
        next = syncAspectStringFormat(workflow, next, value);
      }
      return next;
    });
    setFormError(null);
    if (profile?.images.some((slot) => slot.key === key)) {
      saveImageValue(selected || sidebarWorkflowId, key, typeof value === 'string' ? value : '');
    }
    if (profile?.promptKey === key || key.endsWith('.prompt') || key.endsWith('.value')) {
      if (profile?.promptKey === key) updateParams({ prompt: String(value) });
    }
  };

  const handleUploadImage = async (file: File, key: string) => {
    const r = await comfyuiClient.uploadImage(file, comfyuiHost, authHeader);
    if (!r.ok) throw new Error(r.error.message);
    handleChange(key, r.data.name);
    return r.data.name;
  };

  const handleGalleryPick = async (item: MediaItem, key: string) => {
    if (item.kind !== 'image') {
      toast({ variant: 'destructive', title: '僅支援圖片' });
      return;
    }
    if (item.type === 'input' && !item.subfolder) {
      handleChange(key, item.filename);
      return;
    }
    const res = await fetch(item.url);
    if (!res.ok) throw new Error(`無法讀取來源圖片（HTTP ${res.status}）`);
    const blob = await res.blob();
    const file = new File([blob], item.filename, { type: blob.type || 'image/png' });
    const r = await comfyuiClient.uploadImage(file, comfyuiHost, authHeader);
    if (!r.ok) throw new Error(r.error.message);
    handleChange(key, r.data.name);
    toast({ title: '已轉為參考圖', description: '來源圖片已上傳至 ComfyUI input' });
  };

  const handleExecute = () => {
    if (!workflow || !profile) {
      toast({ variant: 'destructive', title: '尚未載入工作流' });
      return;
    }
    const missing = validateRequiredImages(profile, values);
    if (missing) {
      setFormError(missing);
      toast({ variant: 'destructive', title: '還不能執行', description: missing });
      return;
    }
    const finalWorkflow = finalizeCustomWorkflow(workflow, values, profile);
    const prompt = profile.promptKey ? String(values[profile.promptKey] ?? '') : useGenerationStore.getState().params.prompt;
    updateParams({ customWorkflow: finalWorkflow, prompt, localWorkflowId: selected || sidebarWorkflowId });
    submit({ customWorkflow: finalWorkflow, prompt });
  };

  const otherParams = useMemo(() => {
    if (!parsed || !workflow || !profile) return [];
    const primary = new Set(profile.primaryParamKeys);
    return parsed.params.filter((p) => !primary.has(p.key) && !isJunkParam(p, workflow));
  }, [parsed, workflow, profile]);

  const generateDisabled = Boolean(profile && validateRequiredImages(profile, values));

  return (
    <div className="space-y-5">
      {sidebarWorkflowId && (
        <p className="text-xs text-muted-foreground">{sidebarMeta.description}</p>
      )}
      <div className="space-y-1.5">
        <Label>本機工作流</Label>
        <Select value={selected || sidebarWorkflowId || undefined} onValueChange={handlePick} disabled={loadingList || loadingFile}>
          <SelectTrigger>
            <SelectValue placeholder={loadingList ? '正在讀取本機清單…' : loadingFile ? '正在載入工作流…' : '選擇本機已有的工作流'} />
          </SelectTrigger>
          <SelectContent>
            {(catalog?.groups || []).map((group) =>
              group.files.map((f) => (
                <SelectItem key={`${group.id}::${f.rel}`} value={`${group.id}::${f.rel}`}>
                  {fileLabel(group.id, group.label, f.rel, f.label)}
                </SelectItem>
              )),
            )}
          </SelectContent>
        </Select>
        <p className="text-xs text-muted-foreground">
          常用工作流也可從左側「自訂工作流」直接選取。此處仍可選其他本機檔，或改為上傳 JSON。
        </p>
      </div>

      <details className="rounded-md border px-3 py-2">
        <summary className="cursor-pointer text-xs text-muted-foreground">改為上傳工作流 JSON</summary>
        <div className="pt-2">
          <WorkflowUpload onLoad={handleLoad} />
        </div>
      </details>

      {!parsed && (
        <div className="space-y-2">
          <Separator />
          <p className="text-sm text-muted-foreground">
            {loadingFile
              ? '正在載入側欄選取的工作流…'
              : '先從左側或上方選擇本機工作流，或上傳 ComfyUI 工作流 JSON。'}
          </p>
        </div>
      )}

      {parsed && workflow && profile && (
        <>
          <Separator />
          <p className="text-xs text-muted-foreground">{profile.help}</p>

          {profile.images.length > 0 && (
            <div className="space-y-3">
              {profile.images.map((slot) => (
                <div key={slot.key} className="space-y-1">
                  <ImageUpload
                    label={slot.required ? `${slot.label}（必填）` : slot.label}
                    value={currentImageName(values, slot.key)}
                    onChange={(data) => {
                      if (!data) handleChange(slot.key, '');
                    }}
                    onUpload={(file) => handleUploadImage(file, slot.key)}
                    onGalleryDrop={(item) => handleGalleryPick(item, slot.key)}
                    expanded
                  />
                </div>
              ))}
            </div>
          )}

          {profile.promptKey && (
            <div className="space-y-1.5">
              <Label>{profile.promptLabel}</Label>
              <Textarea
                value={String(values[profile.promptKey] ?? '')}
                onChange={(e) => handleChange(profile.promptKey!, e.target.value)}
                placeholder={profile.promptPlaceholder}
                rows={4}
                className="resize-none"
              />
            </div>
          )}

          <div className="space-y-4">
            {profile.aspectKey && (
              <div className="space-y-1.5">
                <Label>畫面比例</Label>
                <Select
                  value={String(values[profile.aspectKey] ?? '')}
                  onValueChange={(v) => handleChange(profile.aspectKey!, v)}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="選擇比例" />
                  </SelectTrigger>
                  <SelectContent>
                    {aspectOptions(values[profile.aspectKey]).map((o) => (
                      <SelectItem key={o} value={o}>
                        {o}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            {profile.megapixelsKey && (
              <div className="space-y-1.5">
                <Label>解析度（百萬像素）</Label>
                <Input
                  type="number"
                  min={0.5}
                  max={16}
                  step={0.5}
                  value={Number(values[profile.megapixelsKey] ?? 1)}
                  onChange={(e) => handleChange(profile.megapixelsKey!, Number(e.target.value))}
                  className="font-mono"
                />
                <p className="text-xs text-muted-foreground">工作流預設可能較高（例如 8 MP）。可先改成 1–2 以加快測試。</p>
              </div>
            )}

            {profile.editMegapixelsKey && (
              <div className="space-y-1.5">
                <Label>輸出畫布（百萬像素）</Label>
                <Input
                  type="number"
                  min={0.5}
                  max={16}
                  step={0.5}
                  value={Number(values[profile.editMegapixelsKey] ?? 4)}
                  onChange={(e) => handleChange(profile.editMegapixelsKey!, Number(e.target.value))}
                  className="font-mono"
                />
              </div>
            )}

            {profile.seedKey && (
              <div className="space-y-1.5">
                <Label>Seed</Label>
                <div className="flex items-center gap-2">
                  <Input
                    type="number"
                    value={Number(values[profile.seedKey] ?? 0)}
                    onChange={(e) => handleChange(profile.seedKey!, Number(e.target.value))}
                    className="font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => handleChange(profile.seedKey!, randomSeed())}
                    className="rounded-md border p-2 text-muted-foreground hover:text-foreground"
                    title="隨機 Seed"
                  >
                    <Dices className="h-4 w-4" />
                  </button>
                </div>
              </div>
            )}

            {profile.loraStrengthKey && (
              <div className="space-y-1.5">
                <Label>LoRA 強度</Label>
                <Input
                  type="number"
                  min={0}
                  max={2}
                  step={0.05}
                  value={Number(values[profile.loraStrengthKey] ?? 1)}
                  onChange={(e) => handleChange(profile.loraStrengthKey!, Number(e.target.value))}
                  className="font-mono"
                />
              </div>
            )}

            {profile.upsamplerKey && (
              <div className="flex items-center justify-between gap-3">
                <div>
                  <Label>使用提示詞增強</Label>
                  <p className="text-xs text-muted-foreground">開啟後會先把短指令擴寫再送給模型。</p>
                </div>
                <Switch
                  checked={Boolean(values[profile.upsamplerKey])}
                  onCheckedChange={(v) => handleChange(profile.upsamplerKey!, v)}
                />
              </div>
            )}
          </div>

          {formError && <p className="text-xs text-destructive">{formError}</p>}

          <GenerationControls
            onGenerate={handleExecute}
            onInterrupt={interrupt}
            label="執行工作流"
            disabled={generateDisabled}
          />
          {generateDisabled && (
            <p className="text-sm font-medium text-destructive">{validateRequiredImages(profile, values)}</p>
          )}

          {otherParams.length > 0 && (
            <details className="group space-y-1">
              <summary className="flex cursor-pointer items-center gap-1.5 text-sm font-semibold select-none [&::-webkit-details-marker]:hidden">
                <span className="transition-transform group-open:rotate-90">▸</span>
                其他參數
                <span className="text-xs font-normal text-muted-foreground">({otherParams.length})</span>
              </summary>
              <div className="pt-1.5">
                <WorkflowParams params={otherParams} values={values} onChange={handleChange} />
              </div>
            </details>
          )}

          <details className="group space-y-1">
            <summary className="flex cursor-pointer items-center gap-1.5 text-xs text-muted-foreground select-none [&::-webkit-details-marker]:hidden">
              <span className="transition-transform group-open:rotate-90">▸</span>
              進階：原始工作流 JSON
            </summary>
            <div className="pt-1.5">
              <WorkflowEditor workflow={workflow} />
            </div>
          </details>
        </>
      )}
    </div>
  );
}
