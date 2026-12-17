'use client';

import { useCallback, useMemo, useRef, useState } from 'react';
import { Loader2, Copy, Check } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { Separator } from '@/components/ui/separator';
import { toast } from '@/hooks/use-toast';
import { modeToToolId, useLocalToolsStatus, type LocalToolId } from '@/hooks/use-local-tools-status';
import type { Mode } from '@/types/workflow';

const ACCEPT: Record<LocalToolId, string> = {
  ocr: 'image/png,image/jpeg,image/webp,image/gif,image/bmp,image/tiff,application/pdf,.png,.jpg,.jpeg,.webp,.gif,.bmp,.tif,.tiff,.pdf',
  transcribe: 'audio/*,video/*,.wav,.mp3,.flac,.ogg,.m4a,.aac,.mp4,.webm,.mov,.mkv,.avi',
  diarize: 'audio/*,video/*,.wav,.mp3,.flac,.ogg,.m4a,.aac,.mp4,.webm,.mov,.mkv,.avi',
};

const LABELS: Record<LocalToolId, { button: string; hint: string; kinds: string }> = {
  ocr: { button: '辨識文字', hint: '上傳圖片或 PDF', kinds: '支援 PNG / JPG / WEBP / PDF' },
  transcribe: { button: '轉成文字', hint: '上傳音訊或影片', kinds: '支援 WAV / MP3 / M4A / MP4 / WEBM / MOV' },
  diarize: { button: '分離說話人', hint: '上傳音訊或影片', kinds: '支援 WAV / MP3 / M4A / MP4 / WEBM / MOV' },
};

export function LocalToolsPanel({ mode }: { mode: Mode }) {
  const toolId = modeToToolId(mode);
  const { tool, data, loading, refresh } = useLocalToolsStatus(toolId);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [previewKind, setPreviewKind] = useState<'image' | 'audio' | 'video' | 'file'>('file');
  const [task, setTask] = useState<'text' | 'table' | 'formula' | 'custom'>('text');
  const [prompt, setPrompt] = useState('');
  const [language, setLanguage] = useState('');
  const [withTranscript, setWithTranscript] = useState(true);
  const [busy, setBusy] = useState(false);
  const [resultText, setResultText] = useState('');
  const [extraText, setExtraText] = useState('');
  const [copied, setCopied] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const ready = Boolean(tool?.ready);
  const blockedReason = !tool
    ? data?.error || (loading ? '正在檢查本機權重與套件…' : '尚未取得就緒狀態')
    : tool.ready
      ? ''
      : tool.reason || '權重未齊';

  const onPick = useCallback((next: File | null) => {
    if (preview && preview.startsWith('blob:')) URL.revokeObjectURL(preview);
    setFile(next);
    setResultText('');
    setExtraText('');
    if (!next) {
      setPreview(null);
      return;
    }
    const type = next.type || '';
    const name = next.name.toLowerCase();
    if (type.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp|tiff?)$/.test(name)) {
      setPreviewKind('image');
      setPreview(URL.createObjectURL(next));
    } else if (type.startsWith('video/') || /\.(mp4|webm|mov|mkv|avi)$/.test(name)) {
      setPreviewKind('video');
      setPreview(URL.createObjectURL(next));
    } else if (type.startsWith('audio/') || /\.(wav|mp3|flac|ogg|m4a|aac|opus)$/.test(name)) {
      setPreviewKind('audio');
      setPreview(URL.createObjectURL(next));
    } else {
      setPreviewKind('file');
      setPreview(null);
    }
  }, [preview]);

  const submit = useCallback(async () => {
    if (!toolId || !file) return;
    if (!ready) {
      toast({ variant: 'destructive', title: '權重或套件未齊', description: blockedReason });
      return;
    }
    const form = new FormData();
    form.append('file', file);
    if (toolId === 'ocr') {
      form.append('task', task);
      if (task === 'custom') form.append('prompt', prompt);
    }
    if (toolId === 'transcribe' || toolId === 'diarize') {
      if (language.trim()) form.append('language', language.trim());
    }
    if (toolId === 'diarize' && withTranscript) form.append('withTranscript', '1');

    setBusy(true);
    setResultText('');
    setExtraText('');
    try {
      const res = await fetch(`/api/local-tools/${toolId === 'ocr' ? 'ocr' : toolId}`, {
        method: 'POST',
        body: form,
      });
      const json = await res.json();
      if (!json?.ok) {
        const msg = json?.error || `失敗（HTTP ${res.status}）`;
        toast({ variant: 'destructive', title: '本機工具失敗', description: msg });
        setResultText(msg);
        if (json?.trace) setExtraText(String(json.trace));
        return;
      }
      if (toolId === 'ocr') {
        setResultText(String(json.text || ''));
      } else if (toolId === 'transcribe') {
        setResultText(String(json.text || ''));
        if (json.srt) setExtraText(String(json.srt));
      } else {
        const attributed = String(json.attributed_text || '');
        setResultText(attributed || String(json.text || ''));
        const rttm = String(json.rttm || '');
        setExtraText(rttm);
      }
      const dev = json.device?.device ? `（${json.device.device}）` : '';
      toast({ title: '完成', description: `本機工具已產出結果${dev}` });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '請求失敗';
      toast({ variant: 'destructive', title: '本機工具失敗', description: msg });
      setResultText(msg);
    } finally {
      setBusy(false);
    }
  }, [toolId, file, ready, blockedReason, task, prompt, language, withTranscript]);

  const copy = useCallback(async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
      toast({ title: '已複製' });
    } catch {
      toast({ variant: 'destructive', title: '複製失敗' });
    }
  }, []);

  const labels = toolId ? LABELS[toolId] : null;
  const dropHint = useMemo(() => {
    if (!file) return null;
    const mb = file.size / (1024 * 1024);
    return `${file.name}（${mb >= 1 ? mb.toFixed(1) + ' MB' : Math.max(1, Math.round(file.size / 1024)) + ' KB'}）`;
  }, [file]);

  if (!toolId || !labels) return null;

  return (
    <div className="space-y-5">
      <div className="rounded-md border px-3 py-2 text-xs">
        {loading && !tool ? (
          <p className="text-muted-foreground">正在檢查本機權重與套件…</p>
        ) : ready ? (
          <p className="text-muted-foreground">
            就緒 — {tool?.model}，本機推論，不經 ComfyUI，也不使用 5070 Ti。
          </p>
        ) : (
          <div className="space-y-1">
            <p className="text-destructive">權重或套件未齊，無法執行。</p>
            <p className="text-muted-foreground break-words">{blockedReason}</p>
            <button type="button" className="underline text-muted-foreground" onClick={() => void refresh()}>
              重新檢查
            </button>
          </div>
        )}
      </div>

      <div className="space-y-1.5">
        <span className="text-xs text-muted-foreground">{labels.hint}</span>
        <div
          className="flex min-h-[140px] cursor-pointer flex-col items-center justify-center rounded-md border border-dashed p-3 text-center"
          onClick={() => inputRef.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
          }}
          onDrop={(e) => {
            e.preventDefault();
            const f = e.dataTransfer.files?.[0];
            if (f) onPick(f);
          }}
        >
          {previewKind === 'image' && preview ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={preview} alt={file?.name || 'preview'} className="max-h-36 rounded object-contain" />
          ) : previewKind === 'video' && preview ? (
            <video src={preview} className="max-h-36 rounded" controls />
          ) : previewKind === 'audio' && preview ? (
            <audio src={preview} className="w-full" controls />
          ) : (
            <>
              <p className="text-sm text-muted-foreground">點擊或拖放檔案</p>
              <p className="mt-1 text-xs text-muted-foreground">{labels.kinds}</p>
            </>
          )}
          {dropHint && <p className="mt-2 text-xs text-foreground">{dropHint}</p>}
          <input
            ref={inputRef}
            type="file"
            accept={ACCEPT[toolId]}
            className="hidden"
            onChange={(e) => onPick(e.target.files?.[0] || null)}
          />
        </div>
        {file && (
          <button
            type="button"
            className="text-xs text-muted-foreground underline"
            onClick={() => onPick(null)}
          >
            清除檔案
          </button>
        )}
      </div>

      {toolId === 'ocr' && (
        <div className="space-y-2">
          <Label>辨識類型</Label>
          <div className="grid grid-cols-2 gap-2 text-sm">
            {(
              [
                ['text', '文字'],
                ['table', '表格'],
                ['formula', '公式'],
                ['custom', '自訂提示'],
              ] as const
            ).map(([id, label]) => (
              <label key={id} className="flex items-center gap-2 rounded-md border px-2 py-1.5">
                <input
                  type="radio"
                  name="ocr-task"
                  checked={task === id}
                  onChange={() => setTask(id)}
                />
                <span>{label}</span>
              </label>
            ))}
          </div>
          {task === 'custom' && (
            <Textarea
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="例如：請按下列 JSON 格式輸出圖中資訊…"
              rows={5}
            />
          )}
        </div>
      )}

      {(toolId === 'transcribe' || toolId === 'diarize') && (
        <div className="space-y-1.5">
          <Label>語言（可選）</Label>
          <Input
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
            placeholder="例如 zh、en，留空則自動偵測"
          />
        </div>
      )}

      {toolId === 'diarize' && (
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={withTranscript}
            onChange={(e) => setWithTranscript(e.target.checked)}
          />
          <span>完成後再用 Whisper 產出帶說話人的逐字稿</span>
        </label>
      )}

      <Separator />

      <Button onClick={() => void submit()} disabled={busy || !file || !ready} className="w-full">
        {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <span className="mr-2">✦</span>}
        {busy ? '處理中…' : labels.button}
      </Button>
      {!ready && <p className="text-xs text-destructive">{blockedReason}</p>}

      {resultText && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <Label>結果</Label>
            <button
              type="button"
              className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
              onClick={() => void copy(resultText)}
            >
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              複製
            </button>
          </div>
          <Textarea value={resultText} readOnly rows={10} className="font-mono text-xs" />
        </div>
      )}

      {extraText && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <Label>{toolId === 'transcribe' ? 'SRT 字幕' : toolId === 'diarize' ? 'RTTM 時段' : '附加資訊'}</Label>
            <button
              type="button"
              className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
              onClick={() => void copy(extraText)}
            >
              <Copy className="h-3.5 w-3.5" />
              複製
            </button>
          </div>
          <Textarea value={extraText} readOnly rows={8} className="font-mono text-xs" />
        </div>
      )}
    </div>
  );
}
