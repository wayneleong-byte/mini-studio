'use client';

import { useCallback, useEffect, useState } from 'react';
import { FolderOpen, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { toast } from '@/hooks/use-toast';
import { copyTextToClipboard } from '@/lib/media-fs-client';
import type { Mode } from '@/types/workflow';

const GPU_WARN =
  '此工具可能與 ComfyUI 爭用 RTX 5070 Ti。請錯開生成任務再啟動，Mini Studio 不會為此結束或遷移 Comfy。';

type FaceStatus = {
  ok?: boolean;
  running?: boolean;
  ready?: boolean;
  owned?: boolean;
  pid?: number;
  port?: number;
  error?: string;
  uiPath?: string;
};

function FaceFusionPanel() {
  const [status, setStatus] = useState<FaceStatus | null>(null);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch('/api/local-tools/facefusion', { cache: 'no-store' });
      const json = (await res.json()) as FaceStatus;
      setStatus(json);
    } catch (err) {
      setStatus({ ok: false, error: err instanceof Error ? err.message : '無法讀取狀態' });
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const start = async () => {
    setBusy(true);
    try {
      const res = await fetch('/api/local-tools/facefusion', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'start' }),
      });
      const json = (await res.json()) as FaceStatus & { error?: string };
      setStatus(json);
      if (!json?.ready && !json?.running) {
        toast({ variant: 'destructive', title: '無法啟動 FaceFusion', description: json?.error || '啟動失敗' });
      } else {
        const url = json?.uiPath || '/facefusion-ui/';
        const w = window.open(url, '_blank', 'noopener,noreferrer');
        toast({
          title: 'FaceFusion 已啟動',
          description: w ? `已在新分頁打開 ${url}` : `請按「在新分頁打開」（${url}）`,
        });
      }
    } catch (err) {
      toast({ variant: 'destructive', title: '無法啟動 FaceFusion', description: err instanceof Error ? err.message : '請求失敗' });
    } finally {
      setBusy(false);
      void refresh();
    }
  };

  const stop = async () => {
    setBusy(true);
    try {
      const res = await fetch('/api/local-tools/facefusion', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'stop' }),
      });
      const json = (await res.json()) as FaceStatus;
      setStatus(json);
      toast({ title: '已停止 Mini Studio 啟動的 FaceFusion 介面' });
    } catch (err) {
      toast({ variant: 'destructive', title: '停止失敗', description: err instanceof Error ? err.message : '請求失敗' });
    } finally {
      setBusy(false);
    }
  };

  const ready = Boolean(status?.ready);

  return (
    <div className="space-y-4">
      <div className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs">{GPU_WARN}</div>
      <p className="text-xs text-muted-foreground">
        用來做人臉交換或修飾。按「啟動官方介面」後才會開啟本機已安裝的官方 FaceFusion 頁面（新分頁），不會在 Mini Studio 開機時自動執行。
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={() => void start()} disabled={busy || ready}>
          {busy ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : null}
          啟動官方介面
        </Button>
        <Button variant="outline" onClick={() => void stop()} disabled={busy || !status?.owned}>
          停止介面
        </Button>
        <Button variant="ghost" size="sm" onClick={() => void refresh()} disabled={busy}>
          重新檢查
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        {ready ? '介面已就緒。官方 Gradio 會在新分頁打開，不再嵌入此工作區。' : status?.error || '尚未啟動。按「啟動官方介面」後才會啟動，不會自動執行。'}
      </p>
      {ready ? (
        <Button
          variant="outline"
          onClick={() => {
            const url = status?.uiPath || '/facefusion-ui/';
            const w = window.open(url, '_blank', 'noopener,noreferrer');
            if (!w) {
              toast({ variant: 'destructive', title: '無法打開新分頁', description: url });
            }
          }}
        >
          在新分頁打開官方介面
        </Button>
      ) : (
        <div className="flex h-40 items-center justify-center rounded-md border border-dashed text-xs text-muted-foreground">
          啟動後會以新分頁打開官方 Gradio（/facefusion-ui/），不會嵌入此處
        </div>
      )}
    </div>
  );
}

function ScraplingPanel() {
  const [url, setUrl] = useState('');
  const [fetcher, setFetcher] = useState<'fetcher' | 'stealthy'>('fetcher');
  const [method, setMethod] = useState<'get' | 'post'>('get');
  const [selector, setSelector] = useState('');
  const [selectorType, setSelectorType] = useState<'css' | 'xpath'>('css');
  const [format, setFormat] = useState<'text' | 'html' | 'markdown'>('text');
  const [insecure, setInsecure] = useState(false);
  const [downloadImages, setDownloadImages] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState('');
  const [imageDir, setImageDir] = useState('');
  const [imageFiles, setImageFiles] = useState<{ name: string; url: string; bytes: number }[]>([]);
  const [imageMeta, setImageMeta] = useState<{ found: number; saved: number; errors: { url?: string; error: string }[] } | null>(null);

  const run = async () => {
    if (!url.trim()) {
      toast({ variant: 'destructive', title: '請輸入網址' });
      return;
    }
    setBusy(true);
    setResult('');
    setImageDir('');
    setImageFiles([]);
    setImageMeta(null);
    try {
      const res = await fetch('/api/local-tools/scrapling', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: url.trim(),
          fetcher,
          method,
          selector: selector.trim(),
          selectorType,
          format,
          insecure,
          downloadImages,
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        text?: string;
        error?: string;
        found?: number;
        saved?: number;
        dir?: string;
        files?: { name: string; url: string; bytes: number }[];
        errors?: { url?: string; error: string }[];
      };
      if (!json?.ok) {
        const msg = json?.error || `失敗（HTTP ${res.status}）`;
        setResult(msg);
        toast({ variant: 'destructive', title: 'Scrapling 失敗', description: msg });
        return;
      }
      setResult(String(json.text || ''));
      if (downloadImages) {
        setImageDir(String(json.dir || ''));
        setImageFiles(Array.isArray(json.files) ? json.files : []);
        setImageMeta({
          found: Number(json.found || 0),
          saved: Number(json.saved || 0),
          errors: Array.isArray(json.errors) ? json.errors : [],
        });
        toast({
          title: '擷取完成',
          description: `已儲存 ${Number(json.saved || 0)} 張圖像（找到 ${Number(json.found || 0)}）`,
        });
      } else {
        toast({ title: '擷取完成' });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : '請求失敗';
      setResult(msg);
      toast({ variant: 'destructive', title: 'Scrapling 失敗', description: msg });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <p className="text-xs text-muted-foreground">
        用途：輸入一個網址，把該頁的文字或 HTML 抓下來顯示在下方。可另勾「下載圖像」，把頁內圖片存到本機 Comfy 輸入資料夾。使用本機已安裝的 Scrapling 0.5.1，不會送到 ComfyUI。沒有獨立視窗，只能在此操作。
      </p>
      <div className="space-y-1.5">
        <Label>網址</Label>
        <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://example.com" />
      </div>
      <div className="grid grid-cols-2 gap-2 text-sm">
        <div className="space-y-1.5">
          <Label>擷取方式</Label>
          <select
            className="h-9 w-full rounded-md border bg-background px-2 text-sm"
            value={fetcher}
            onChange={(e) => setFetcher(e.target.value as 'fetcher' | 'stealthy')}
          >
            <option value="fetcher">一般擷取</option>
            <option value="stealthy">較能避開阻擋（Stealthy）</option>
          </select>
        </div>
        <div className="space-y-1.5">
          <Label>方法</Label>
          <select
            className="h-9 w-full rounded-md border bg-background px-2 text-sm"
            value={method}
            onChange={(e) => setMethod(e.target.value as 'get' | 'post')}
          >
            <option value="get">GET</option>
            <option value="post">POST</option>
          </select>
        </div>
      </div>
      <div className="space-y-1.5">
        <Label>選擇器（可選）</Label>
        <div className="flex gap-2">
          <select
            className="h-9 rounded-md border bg-background px-2 text-sm"
            value={selectorType}
            onChange={(e) => setSelectorType(e.target.value as 'css' | 'xpath')}
          >
            <option value="css">CSS</option>
            <option value="xpath">XPath</option>
          </select>
          <Input value={selector} onChange={(e) => setSelector(e.target.value)} placeholder="例如 title 或 //h1" />
        </div>
      </div>
      <div className="space-y-1.5">
        <Label>輸出格式</Label>
        <select
          className="h-9 w-full rounded-md border bg-background px-2 text-sm"
          value={format}
          onChange={(e) => setFormat(e.target.value as 'text' | 'html' | 'markdown')}
        >
          <option value="text">文字</option>
          <option value="html">HTML</option>
          <option value="markdown">Markdown</option>
        </select>
      </div>
      <label className="flex items-start gap-2 text-xs text-muted-foreground">
        <input
          type="checkbox"
          className="mt-0.5"
          checked={downloadImages}
          onChange={(e) => setDownloadImages(e.target.checked)}
        />
        <span>下載圖像。會把頁內圖像存到本機資料夾（ComfyUI 共用 input\scrapling），不影響純文字擷取。</span>
      </label>
      <label className="flex items-start gap-2 text-xs text-muted-foreground">
        <input
          type="checkbox"
          className="mt-0.5"
          checked={insecure}
          onChange={(e) => setInsecure(e.target.checked)}
        />
        <span>不驗證 TLS（不安全）。僅在出現憑證錯誤、且一般擷取仍失敗時勾選。</span>
      </label>
      <Button onClick={() => void run()} disabled={busy} className="w-full">
        {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
        {busy ? '擷取中…' : '開始擷取'}
      </Button>
      {imageDir && (
        <div className="space-y-2 rounded-md border bg-muted/30 px-3 py-2">
          <Label>已下載圖像</Label>
          <p className="text-xs text-muted-foreground">
            找到 {imageMeta?.found ?? 0} 張，已儲存 {imageMeta?.saved ?? 0} 張。
          </p>
          <p className="text-xs text-muted-foreground break-all">資料夾：{imageDir}</p>
          <Button
            variant="outline"
            size="sm"
            onClick={async () => {
              const ok = await copyTextToClipboard(imageDir);
              toast({
                title: ok ? '已複製路徑' : '無法複製，請手動選取路徑',
                description: imageDir,
              });
            }}
          >
            複製路徑
          </Button>
          {imageFiles.length > 0 && (
            <ul className="max-h-48 space-y-1 overflow-auto text-xs font-mono">
              {imageFiles.map((file) => (
                <li key={file.name} className="break-all">
                  {file.name}（{file.bytes} bytes）
                </li>
              ))}
            </ul>
          )}
          {!!imageMeta?.errors?.length && (
            <details className="text-xs text-muted-foreground">
              <summary>略過或失敗 {imageMeta.errors.length} 項</summary>
              <ul className="mt-1 max-h-32 space-y-1 overflow-auto">
                {imageMeta.errors.map((err, i) => (
                  <li key={`${err.url || 'err'}-${i}`} className="break-all">
                    {err.error}
                    {err.url ? ` — ${err.url}` : ''}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}
      {result && (
        <div className="space-y-1.5">
          <Label>結果</Label>
          <Textarea value={result} readOnly rows={12} className="font-mono text-xs" />
        </div>
      )}
    </div>
  );
}


export function LocalAppsPanel({ mode }: { mode: Mode }) {
  if (mode === 'facefusion') return <FaceFusionPanel />;
  if (mode === 'scrapling') return <ScraplingPanel />;
  return null;
}
