'use client';

import { useState } from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { CheckCircle2, FolderOpen, Loader2, Plug, PlugZap, Save, Unplug, XCircle } from 'lucide-react';
import { useSettingsStore } from '@/stores/settings-store';
import { useComfyUI } from '@/hooks/use-comfyui';
import { SystemInfo } from '@/components/settings/system-info';
import { ResourceInspector } from '@/components/settings/resource-inspector';
import { toast } from '@/hooks/use-toast';
import { openComfyFolder } from '@/lib/media-fs-client';

interface TestResult {
  ok: boolean;
  ms: number;
  host: string;
}

const STATUS_LABEL: Record<string, string> = {
  connected: '已連線',
  connecting: '連線中',
  reconnecting: '重連中',
  disconnected: '已斷線',
};

export function ComfyUIConfig() {
  const { comfyuiHost, setHost } = useSettingsStore();
  const { testConnection, testing, testError, systemInfo, isConnected, wsStatus, connect, disconnect } = useComfyUI();
  const [hostDraft, setHostDraft] = useState(comfyuiHost);
  const [lastResult, setLastResult] = useState<TestResult | null>(null);
  const [opening, setOpening] = useState<'output' | 'input' | null>(null);

  const handleSave = () => {
    const h = hostDraft.trim().replace(/\/+$/, '');
    setHost(h);
    toast({ title: '已儲存', description: `ComfyUI 地址：${h || '未設定'}` });
  };

  const handleTest = async () => {
    const h = hostDraft.trim().replace(/\/+$/, '');
    setHost(h);
    setLastResult(null);
    const t0 = Date.now();
    const ok = await testConnection();
    const ms = Date.now() - t0;
    setLastResult({ ok, ms, host: h });
    if (ok) {
      toast({ title: '連接成功', description: 'ComfyUI 可正常連線' });
    } else {
      toast({
        variant: 'destructive',
        title: '連接失敗',
        description: '無法連接到 ComfyUI，請檢查地址與服務狀態',
      });
    }
  };

  const handleDisconnect = () => {
    disconnect();
    toast({
      title: '已斷線',
      description: '已關閉 Mini Studio 與 ComfyUI 的 WebSocket。ComfyUI 行程仍在執行，不會另外啟動 8188。',
    });
  };

  const handleReconnect = () => {
    const h = hostDraft.trim().replace(/\/+$/, '');
    setHost(h);
    connect({ force: true });
    toast({ title: '正在重新連線', description: '只重連 WebSocket，不會啟動新的 ComfyUI。' });
  };

  const handleOpenFolder = async (which: 'output' | 'input') => {
    setOpening(which);
    const result = await openComfyFolder(which);
    setOpening(null);
    if (!result.ok) {
      toast({ variant: 'destructive', title: '無法取得路徑', description: result.error });
      return;
    }
    toast({
      title: result.copied ? '已複製路徑' : '路徑如下（自動複製失敗，請手動複製）',
      description: result.path || '',
    });
  };

  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <Label>ComfyUI 伺服器地址</Label>
        <Input
          value={hostDraft}
          onChange={(e) => setHostDraft(e.target.value)}
          placeholder="http://127.0.0.1:8188"
        />
        <p className="text-xs text-muted-foreground">
          地址將保存在瀏覽器 localStorage。ComfyUI 只聽 127.0.0.1:8188，區網開頁時走同源代理。
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={handleSave} variant="outline">
          <Save className="mr-1 h-4 w-4" /> 儲存
        </Button>
        <Button onClick={() => void handleTest()} disabled={testing}>
          {testing ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Plug className="mr-1 h-4 w-4" />}
          測試連接
        </Button>
        <Button onClick={handleDisconnect} variant="outline" disabled={wsStatus === 'disconnected'}>
          <Unplug className="mr-1 h-4 w-4" /> 斷線
        </Button>
        <Button onClick={handleReconnect} variant="outline">
          <PlugZap className="mr-1 h-4 w-4" /> 重新連線
        </Button>
      </div>

      <div className="flex items-center gap-2 text-sm">
        <span className={`h-2.5 w-2.5 rounded-full ${isConnected ? 'bg-success' : 'bg-destructive'}`} />
        <span>WebSocket 狀態：{STATUS_LABEL[wsStatus] || wsStatus}</span>
      </div>
      <p className="text-xs text-muted-foreground">
        「斷線」只關閉 Mini Studio 客戶端的 WebSocket，不會結束 ComfyUI，也不會啟動第二個 8188。
      </p>

      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="outline"
          onClick={() => void handleOpenFolder('output')}
          disabled={opening !== null}
        >
          {opening === 'output' ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <FolderOpen className="mr-1 h-4 w-4" />}
          複製生成圖像路徑
        </Button>
        <Button
          variant="outline"
          onClick={() => void handleOpenFolder('input')}
          disabled={opening !== null}
        >
          {opening === 'input' ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <FolderOpen className="mr-1 h-4 w-4" />}
          複製上載圖像路徑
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
            {lastResult.ok ? `連接成功（${lastResult.ms}ms）` : '連接失敗，請檢查地址與服務狀態'}
          </span>
          {lastResult.host && (
            <span className="truncate text-xs text-muted-foreground">{lastResult.host}</span>
          )}
        </div>
      )}

      {!lastResult && testError && <p className="text-sm text-destructive">{testError}</p>}
      {systemInfo && <SystemInfo info={systemInfo} />}
      <ResourceInspector isConnected={isConnected} />
    </div>
  );
}

