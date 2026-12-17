import { unlink } from 'node:fs/promises';
import { NextRequest, NextResponse } from 'next/server';
import { resolveSafeMediaPath } from '@/lib/media-paths';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  let body: { filename?: string; subfolder?: string; type?: string };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ ok: false, error: '無效的請求' }, { status: 400 });
  }

  const type = body.type || 'output';
  if (type !== 'output') {
    return NextResponse.json(
      { ok: false, error: '只允許刪除 Comfy 輸出資料夾內的生成作品' },
      { status: 400 },
    );
  }
  const resolved = resolveSafeMediaPath(type, body.subfolder, body.filename || '');
  if (!resolved.ok) {
    return NextResponse.json({ ok: false, error: resolved.error }, { status: 400 });
  }
  try {
    await unlink(resolved.path);
    return NextResponse.json({ ok: true, deleted: true, path: resolved.path });
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === 'ENOENT') {
      return NextResponse.json({ ok: true, deleted: false, missing: true });
    }
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : '刪除失敗' },
      { status: 500 },
    );
  }
}
