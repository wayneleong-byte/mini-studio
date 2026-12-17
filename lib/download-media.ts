/** 將生成檔名轉成瀏覽器／Windows 可下載的安全檔名（保留副檔名與大部分 Unicode）。 */
export function safeDownloadFilename(name: string, fallbackExt = 'bin'): string {
  const raw = (name || '').split(/[/\\]/).pop() || '';
  const replaced = raw
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/[<>:"|?*]/g, '_')
    .replace(/[#%]/g, '_')
    .replace(/\.+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  const base = replaced || 'download';
  if (!/\.[A-Za-z0-9]{1,8}$/.test(base)) {
    return `${base.slice(0, 160)}.${fallbackExt}`;
  }
  if (base.length <= 180) return base;
  const ext = base.slice(base.lastIndexOf('.'));
  return `${base.slice(0, Math.max(1, 180 - ext.length))}${ext}`;
}

export function contentDispositionAttachment(filename: string): string {
  const safe = safeDownloadFilename(filename, 'bin');
  const ascii = safe.replace(/[^\x20-\x7e]/g, '_') || 'download';
  const encoded = encodeURIComponent(filename || safe).replace(/['()]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return `attachment; filename="${ascii.replace(/"/g, '')}"; filename*=UTF-8''${encoded}`;
}

export async function downloadMediaItem(item: { url: string; filename: string; kind?: string }): Promise<void> {
  const ext =
    item.kind === 'video' ? 'mp4' : item.kind === 'audio' ? 'wav' : item.kind === '3d' ? 'glb' : 'png';
  const filename = safeDownloadFilename(item.filename, ext);
  let res: Response;
  try {
    const u = new URL(item.url, typeof window !== 'undefined' ? window.location.origin : 'http://127.0.0.1');
    u.searchParams.set('download', '1');
    res = await fetch(u.toString());
    if (!res.ok) {
      res = await fetch(item.url);
    }
  } catch {
    res = await fetch(item.url);
  }
  if (!res.ok) {
    throw new Error(`下載失敗（HTTP ${res.status}）`);
  }
  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);
  try {
    const a = document.createElement('a');
    a.href = objectUrl;
    a.download = filename;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
  } finally {
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
  }
}
