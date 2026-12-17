import fs from 'node:fs';
import path from 'node:path';
import { NextRequest, NextResponse } from 'next/server';
import { COMFY_INPUT_DIR } from '@/lib/media-paths';
import { resolveLibraryFile } from '@/lib/pose-costume-library';
import type { PoseCostumeKind } from '@/lib/pose-costume-types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  let body: { kind?: string; id?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: 'JSON 無效' }, { status: 400 });
  }
  const kind = body.kind as PoseCostumeKind | undefined;
  const id = String(body.id || '').trim();
  if (kind !== 'pose' && kind !== 'costume') {
    return NextResponse.json({ ok: false, error: 'kind 必須是 pose 或 costume' }, { status: 400 });
  }
  const rec = resolveLibraryFile(kind, id, 'original');
  if (!rec) {
    return NextResponse.json({ ok: false, error: '找不到該參考原圖' }, { status: 404 });
  }
  const ext = path.extname(rec.path) || '.png';
  const safeId = rec.id.replace(/[^A-Za-z0-9_.-]/g, '_');
  const name = `ss-pc-${kind}-${safeId}${ext}`;
  const dest = path.join(COMFY_INPUT_DIR, name);
  await fs.promises.mkdir(COMFY_INPUT_DIR, { recursive: true });
  await fs.promises.copyFile(rec.path, dest);
  return NextResponse.json({
    ok: true,
    name,
    id: rec.id,
    kind: rec.kind,
    code: rec.code,
    title: rec.title,
    angle: rec.angle,
    angleLabel: rec.angleLabel,
  });
}
