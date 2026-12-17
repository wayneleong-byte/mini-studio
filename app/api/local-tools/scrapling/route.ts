import { spawn } from 'node:child_process';
import path from 'node:path';
import { NextRequest, NextResponse } from 'next/server';
import { scraplingPython } from '@/lib/machine-paths';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

const PY = scraplingPython();

export async function POST(req: NextRequest) {
  let body: {
    url?: string;
    fetcher?: string;
    method?: string;
    selector?: string;
    selectorType?: string;
    format?: string;
    insecure?: boolean;
    downloadImages?: boolean;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ ok: false, error: '無效的請求' }, { status: 400 });
  }
  const url = (body.url || '').trim();
  if (!url || !/^https?:\/\//i.test(url)) {
    return NextResponse.json({ ok: false, error: '請提供有效的 http(s) 網址' }, { status: 400 });
  }

  const script = path.join(process.cwd(), 'scripts', 'run-scrapling.py');
  const args = [
    script,
    '--url', url,
    '--fetcher', body.fetcher === 'stealthy' ? 'stealthy' : 'fetcher',
    '--method', body.method === 'post' ? 'post' : 'get',
    '--format', body.format === 'html' || body.format === 'markdown' ? body.format : 'text',
    '--selector-type', body.selectorType === 'xpath' ? 'xpath' : 'css',
  ];
  if (body.insecure === true) {
    args.push('--insecure');
  }
  if (body.downloadImages === true) {
    args.push('--download-images');
  }
  if ((body.selector || '').trim()) {
    args.push('--selector', body.selector!.trim());
  }

  console.info('[scrapling]', body.fetcher === 'stealthy' ? 'stealthy' : 'fetcher', url, body.insecure === true ? 'insecure' : 'verify', body.downloadImages === true ? 'images' : 'no-images');

  const result = await new Promise<{ code: number | null; stdout: string; stderr: string }>((resolve) => {
    const child = spawn(PY, args, {
      windowsHide: true,
      env: { ...process.env, PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8', PYTHONUNBUFFERED: '1' },
    });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => { try { child.kill(); } catch { /* ignore */ } }, body.downloadImages === true ? 300_000 : 90_000);
    child.stdout.on('data', (b) => { stdout += b.toString('utf8'); });
    child.stderr.on('data', (b) => { stderr += b.toString('utf8'); });
    child.on('error', (err) => {
      clearTimeout(timer);
      resolve({ code: null, stdout, stderr: stderr + '\n' + err.message });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr });
    });
  });

  const text = result.stdout.trim();
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start >= 0 && end > start) {
    try {
      const json = JSON.parse(text.slice(start, end + 1)) as Record<string, unknown>;
      return NextResponse.json(json, { status: json.ok ? 200 : 500 });
    } catch {
      // fall through
    }
  }
  return NextResponse.json(
    { ok: false, error: result.stderr.trim() || text || 'Scrapling 沒有回傳結果' },
    { status: 500 },
  );
}
