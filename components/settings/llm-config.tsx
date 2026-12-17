'use client';

import { useState } from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { CheckCircle2, Loader2, Play, RefreshCw, Save, Sparkles, XCircle } from 'lucide-react';
import { useSettingsStore, getDefaultLlmBaseUrl, DEFAULT_LLM_MODEL, DEFAULT_LLM_BASE_URL } from '@/stores/settings-store';
import { llmClient } from '@/lib/llm-client';
import { toast } from '@/hooks/use-toast';
import { Combobox } from '@/components/ui/combobox';

type Provider = 'lmstudio' | 'custom';

interface TestResult {
  ok: boolean;
  ms: number;
}

function inferProvider(baseUrl: string): Provider {
  return /:1234(?:\/|$)/.test(baseUrl) || baseUrl === DEFAULT_LLM_BASE_URL ? 'lmstudio' : 'custom';
}

function isEmbeddingModel(name: string): boolean {
  return /embed/i.test(name);
}

export function LlmConfig() {
  const {
    llmBaseUrl,
    llmApiKey,
    llmModel,
    setLlmBaseUrl,
    setLlmApiKey,
    setLlmModel,
  } = useSettingsStore();

  const [provider, setProvider] = useState<Provider>(inferProvider(llmBaseUrl));
  const [baseUrlDraft, setBaseUrlDraft] = useState(llmBaseUrl);
  const [apiKeyDraft, setApiKeyDraft] = useState(llmApiKey || '');
  const [modelDraft, setModelDraft] = useState(llmModel);
  const [testing, setTesting] = useState(false);
  const [starting, setStarting] = useState(false);
  const [lastResult, setLastResult] = useState<TestResult | null>(null);
  const [modelOptions, setModelOptions] = useState<string[]>([]);
  const [fetchingModels, setFetchingModels] = useState(false);

  const handleProviderChange = (value: Provider) => {
    setProvider(value);
    if (value === 'lmstudio') {
      setBaseUrlDraft(getDefaultLlmBaseUrl());
      setModelDraft(DEFAULT_LLM_MODEL);
    }
    setModelOptions([]);
    setLastResult(null);
  };

  const currentConfig = () => ({
    baseUrl: baseUrlDraft.trim().replace(/\/+$/, ''),
    model: modelDraft.trim(),
    apiKey: apiKeyDraft.trim() || undefined,
  });

  const handleSave = () => {
    const cfg = currentConfig();
    setLlmBaseUrl(cfg.baseUrl);
    setLlmApiKey(cfg.apiKey);
    setLlmModel(cfg.model || DEFAULT_LLM_MODEL);
    toast({ title: '已儲存', description: '提示詞優化與 AI 對話設定已更新' });
  };

  const handleTest = async () => {
    const cfg = currentConfig();
    if (!cfg.baseUrl) {
      toast({ variant: 'destructive', title: '連接失敗', description: '請填寫 LLM 位址' });
      return;
    }
    setLlmBaseUrl(cfg.baseUrl);
    setLlmApiKey(cfg.apiKey);
    setLlmModel(cfg.model || DEFAULT_LLM_MODEL);
    setTesting(true);
    setLastResult(null);
    const t0 = Date.now();
    const result = await llmClient.test(cfg);
    const ms = Date.now() - t0;
    setTesting(false);
    setLastResult({ ok: result.ok, ms });
    if (result.ok) {
      toast({ title: '連接成功', description: 'LLM 服務可正常連線' });
    } else {
      toast({
        variant: 'destructive',
        title: '連接失敗',
        description: result.error.message,
      });
    }
  };

  const handleFetchModels = async () => {
    const cfg = currentConfig();
    if (!cfg.baseUrl) {
      toast({ variant: 'destructive', title: '取得失敗', description: '請先填寫 LLM 位址' });
      return;
    }
    setFetchingModels(true);
    const result = await llmClient.test(cfg);
    setFetchingModels(false);
    if (!result.ok) {
      toast({ variant: 'destructive', title: '取得失敗', description: result.error.message });
      return;
    }
    const names =
      result.data.data
        ?.map((m) => m.id || m.name || '')
        .filter((n) => n.trim() && !isEmbeddingModel(n))
        .sort() || [];
    setModelOptions(names);
    toast({
      title: '已取得模型列表',
      description: names.length > 0 ? `共 ${names.length} 個對話模型（已略過 embedding）` : '此服務沒有回傳任何對話模型',
    });
  };

  const handleStartServer = async () => {
    setStarting(true);
    try {
      const res = await fetch('/api/llm/server-start', { method: 'POST' });
      const json = (await res.json()) as { ok?: boolean; error?: string; models?: string[] };
      if (!json?.ok) {
        toast({
          variant: 'destructive',
          title: '無法啟動 LM Studio 伺服器',
          description: json?.error || `失敗（HTTP ${res.status}）`,
        });
        return;
      }
      const models = (json.models || []).filter((n) => !isEmbeddingModel(n));
      if (models.length) setModelOptions(models);
      toast({ title: 'LM Studio 伺服器已啟動', description: '可進行測試連接或取得模型列表' });
    } catch (err) {
      toast({
        variant: 'destructive',
        title: '無法啟動 LM Studio 伺服器',
        description: err instanceof Error ? err.message : '請求失敗',
      });
    } finally {
      setStarting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <Label>服務類型</Label>
        <Select value={provider} onValueChange={handleProviderChange}>
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="lmstudio">本機 LM Studio</SelectItem>
            <SelectItem value="custom">OpenAI 相容 API（自訂）</SelectItem>
          </SelectContent>
        </Select>
        <p className="text-xs text-muted-foreground">
          本機 LM Studio 必須先啟動本機伺服器（<span className="font-mono">lms server start</span>
          ），預設位址 {DEFAULT_LLM_BASE_URL}。區網開頁時由 Mini Studio 伺服器代轉，請勿改成區網
          IP。自訂模式可填入任何 OpenAI 相容端點。
        </p>
      </div>

      {provider === 'lmstudio' && (
        <div className="flex items-center gap-2">
          <Button onClick={() => void handleStartServer()} disabled={starting} variant="outline">
            {starting ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Play className="mr-1 h-4 w-4" />}
            啟動本機伺服器
          </Button>
          <p className="text-xs text-muted-foreground">只啟動已載入模型的 HTTP 服務，不會再載入一份 27B。</p>
        </div>
      )}

      <div className="space-y-1.5">
        <Label>API 位址（Base URL）</Label>
        <Input
          value={baseUrlDraft}
          onChange={(e) => setBaseUrlDraft(e.target.value)}
          placeholder={DEFAULT_LLM_BASE_URL}
        />
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <Label>模型名稱</Label>
          <Button
            onClick={() => void handleFetchModels()}
            disabled={fetchingModels || !!testing}
            variant="ghost"
            size="sm"
            className="h-7 gap-1 px-2 text-xs text-muted-foreground"
          >
            {fetchingModels ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : (
              <RefreshCw className="h-3 w-3" />
            )}
            取得模型列表
          </Button>
        </div>
        <Combobox
          value={modelDraft}
          onValueChange={setModelDraft}
          items={modelOptions}
          placeholder={DEFAULT_LLM_MODEL}
        />
        <p className="text-xs text-muted-foreground">請選擇對話／提示詞優化模型，不要選 embedding 模型。</p>
      </div>

      <div className="space-y-1.5">
        <Label>API Key（選填，本機 LM Studio 通常不需要）</Label>
        <Input
          type="password"
          value={apiKeyDraft}
          onChange={(e) => setApiKeyDraft(e.target.value)}
          placeholder="sk-..."
          autoComplete="off"
        />
      </div>

      <div className="flex items-center gap-2">
        <Button onClick={handleSave} variant="outline">
          <Save className="mr-1 h-4 w-4" /> 儲存
        </Button>
        <Button onClick={() => void handleTest()} disabled={testing}>
          {testing ? (
            <Loader2 className="mr-1 h-4 w-4 animate-spin" />
          ) : (
            <Sparkles className="mr-1 h-4 w-4" />
          )}
          測試連接
        </Button>
      </div>

      {lastResult && (
        <div className="flex items-center gap-2 text-sm">
          {lastResult.ok ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-success" />
          ) : (
            <XCircle className="h-4 w-4 shrink-0 text-destructive" />
          )}
          <span className={lastResult.ok ? 'text-success' : 'text-destructive'}>
            {lastResult.ok ? `連接成功（${lastResult.ms}ms）` : '連接失敗，請檢查位址、模型，以及 LM Studio 伺服器是否已啟動'}
          </span>
        </div>
      )}
    </div>
  );
}
