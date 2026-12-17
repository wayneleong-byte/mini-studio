import { access } from 'node:fs/promises';
import { constants as fsConstants } from 'node:fs';
import { NextRequest, NextResponse } from 'next/server';
import {
  COMFY_INPUT_DIR,
  COMFY_OUTPUT_DIR,
  resolveSafeMediaPath,
} from '@/lib/media-paths';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  let body: {
    which?: string;
    filename?: string;
    subfolder?: string;
    type?: string;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ ok: false, error: '無效的請求' }, { status: 400 });
  }

  if (body.which === 'output' || body.which === 'input') {
    const dir = body.which === 'output' ? COMFY_OUTPUT_DIR : COMFY_INPUT_DIR;
    try {
      await access(dir, fsConstants.F_OK);
    } catch {
      return NextResponse.json({ ok: false, error: `找不到資料夾：${dir}`, path: dir }, { status: 404 });
    }
    return NextResponse.json({ ok: true, path: dir });
  }

  const type = body.type || 'output';
  const resolved = resolveSafeMediaPath(type, body.subfolder, body.filename || '');
  if (!resolved.ok) {
    return NextResponse.json({ ok: false, error: resolved.error }, { status: 400 });
  }
  try {
    await access(resolved.path, fsConstants.F_OK);
    return NextResponse.json({ ok: true, path: resolved.path });
  } catch {
    return NextResponse.json({
      ok: true,
      path: resolved.path,
      missing: true,
      note: '檔案不在磁碟上，已回傳完整路徑',
    });
  }
}
