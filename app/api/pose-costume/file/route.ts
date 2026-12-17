import fs from 'node:fs';
import path from 'node:path';
import { NextRequest, NextResponse } from 'next/server';
import { resolveLibraryFile } from '@/lib/pose-costume-library';
import type { PoseCostumeKind } from '@/lib/pose-costume-types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const TYPES: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
};

export async function GET(req: NextRequest) {
  const kind = req.nextUrl.searchParams.get('kind') as PoseCostumeKind | null;
  const id = req.nextUrl.searchParams.get('id') || '';
  const variant = (req.nextUrl.searchParams.get('variant') || 'cover') as 'cover' | 'original';
  if (kind !== 'pose' && kind !== 'costume') {
    return NextResponse.json({ ok: false, error: 'kind 必須是 pose 或 costume' }, { status: 400 });
  }
  if (variant !== 'cover' && variant !== 'original') {
    return NextResponse.json({ ok: false, error: 'variant 必須是 cover 或 original' }, { status: 400 });
  }
  const rec = resolveLibraryFile(kind, id, variant);
  if (!rec) {
    return NextResponse.json({ ok: false, error: '找不到該參考圖' }, { status: 404 });
  }
  const buf = await fs.promises.readFile(rec.path);
  const type = TYPES[path.extname(rec.path).toLowerCase()] || 'application/octet-stream';
  return new NextResponse(new Uint8Array(buf), {
    status: 200,
    headers: {
      'Content-Type': type,
      'Cache-Control': 'public, max-age=86400',
    },
  });
}
