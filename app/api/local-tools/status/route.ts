import { NextResponse } from 'next/server';
import { runWorker, parseWorkerJson } from '@/lib/local-tools-server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const result = await runWorker('check_ready.py', [], 60_000);
    const payload = parseWorkerJson(result.stdout, result.stderr, result);
    const status = payload.ok === true ? 200 : 500;
    return NextResponse.json(payload, { status });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
