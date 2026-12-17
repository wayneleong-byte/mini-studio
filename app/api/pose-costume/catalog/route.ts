import { NextRequest, NextResponse } from 'next/server';
import { getLibrary, searchLibrary } from '@/lib/pose-costume-library';
import type { PoseCostumeKind } from '@/lib/pose-costume-types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const kind = req.nextUrl.searchParams.get('kind') as PoseCostumeKind | null;
  const q = req.nextUrl.searchParams.get('q') || '';
  const limit = Number(req.nextUrl.searchParams.get('limit') || '24');
  if (kind !== 'pose' && kind !== 'costume') {
    return NextResponse.json({ ok: false, error: 'kind 必須是 pose 或 costume' }, { status: 400 });
  }
  try {
    const stats = getLibrary();
    const result = searchLibrary(kind, q, Number.isFinite(limit) ? limit : 24);
    return NextResponse.json({
      ok: true,
      kind,
      q,
      total: result.total,
      groups: result.groups,
      librarySize: stats.records.length,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
