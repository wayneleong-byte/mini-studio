import { NextRequest, NextResponse } from 'next/server';
import { getFaceFusionStatus, startFaceFusion, stopFaceFusion } from '@/lib/facefusion-process';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET() {
  const status = await getFaceFusionStatus();
  return NextResponse.json({ ok: true, ...status, uiPath: '/facefusion-ui/' });
}

export async function POST(req: NextRequest) {
  let action = 'start';
  try {
    const body = (await req.json()) as { action?: string };
    if (body?.action) action = body.action;
  } catch {
    // default start
  }
  if (action === 'stop') {
    const status = await stopFaceFusion();
    return NextResponse.json({ ok: true, ...status, uiPath: '/facefusion-ui/' });
  }
  const status = await startFaceFusion();
  if (!status.ready && !status.running) {
    return NextResponse.json(
      { ok: false, error: status.error || 'FaceFusion 介面未能啟動', ...status },
      { status: 502 },
    );
  }
  return NextResponse.json({ ok: true, ...status, uiPath: '/facefusion-ui/' });
}
