import { NextResponse } from 'next/server';
import {
  runWorker,
  parseWorkerJson,
  saveUpload,
  cleanupDir,
} from '@/lib/local-tools-server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';


function allowedName(name: string, type: string, exts: string[]) {
  const n = (name || '').toLowerCase();
  const t = (type || '').toLowerCase();
  if (exts.some((ext) => n.endsWith(ext))) return true;
  if (exts.includes('.pdf') && (t === 'application/pdf' || t === 'application/x-pdf')) return true;
  if (exts.some((ext) => ['.png', '.jpg', '.jpeg', '.webp', '.bmp', '.tif', '.tiff', '.gif'].includes(ext)) && t.startsWith('image/')) return true;
  if (exts.some((ext) => ['.wav', '.mp3', '.flac', '.ogg', '.m4a'].includes(ext)) && (t.startsWith('audio/') || t.startsWith('video/'))) return true;
  return false;
}

const ACCEPT = ['.png', '.jpg', '.jpeg', '.webp', '.bmp', '.tif', '.tiff', '.gif', '.pdf'];

export async function POST(req: Request) {
  let dir: string | undefined;
  try {
    const form = await req.formData();
    const file = form.get('file');
    if (!(file instanceof File) || file.size <= 0) {
      return NextResponse.json({ ok: false, error: '請上傳檔案' }, { status: 400 });
    }
    const name = (file.name || '').toLowerCase();
    const type = (file.type || '').toLowerCase();
    const okType = allowedName(name, type, ACCEPT);
    if (!okType) {
      return NextResponse.json({ ok: false, error: '不支援的檔案類型' }, { status: 400 });
    }
    const saved = await saveUpload(file, 'ocr');
    dir = saved.dir;
    const extra: string[] = [];
    const task = String(form.get('task') || 'text');
    extra.push('--task', task);
    const prompt = String(form.get('prompt') || '');
    if (task === 'custom' && prompt) extra.push('--prompt', prompt);

    const result = await runWorker('run_ocr.py', ['--input', saved.filePath, ...extra]);
    const payload = parseWorkerJson(result.stdout, result.stderr, result);
    const status = payload.ok === true ? 200 : 500;
    return NextResponse.json(payload, { status });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  } finally {
    await cleanupDir(dir);
  }
}
