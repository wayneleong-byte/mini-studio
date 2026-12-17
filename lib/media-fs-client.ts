import type { MediaItem } from '@/types/workflow';

export type FsResult = {
  ok: true;
  path?: string;
  note?: string;
  missing?: boolean;
  copied?: boolean;
} | { ok: false; error: string; path?: string; copied?: boolean };

async function post(url: string, body: unknown): Promise<FsResult> {
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const json = (await res.json()) as FsResult & { error?: string };
    if (!res.ok || !json?.ok) {
      return { ok: false, error: json?.error || `失敗（HTTP ${res.status}）`, path: json?.path };
    }
    return json;
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : '請求失敗' };
  }
}

/** navigator.clipboard plus execCommand fallback (LAN is often an insecure http context). */
export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (!text) return false;
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fall through to execCommand
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '0';
    ta.style.left = '-9999px';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    ta.setSelectionRange(0, ta.value.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

async function copyReturnedPath(result: FsResult): Promise<FsResult> {
  if (!result.ok) return result;
  const path = result.path || '';
  const copied = path ? await copyTextToClipboard(path) : false;
  return { ...result, path, copied };
}

export function openComfyFolder(which: 'output' | 'input'): Promise<FsResult> {
  return post('/api/fs/open', { which }).then(copyReturnedPath);
}

export function revealMedia(item: Pick<MediaItem, 'filename' | 'subfolder' | 'type'>): Promise<FsResult> {
  return post('/api/fs/open', {
    filename: item.filename,
    subfolder: item.subfolder,
    type: item.type || 'output',
  }).then(copyReturnedPath);
}

export function deleteGeneratedMedia(item: Pick<MediaItem, 'filename' | 'subfolder' | 'type'>): Promise<FsResult> {
  return post('/api/fs/delete', {
    filename: item.filename,
    subfolder: item.subfolder,
    type: item.type || 'output',
  });
}
