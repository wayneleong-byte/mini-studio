import { spawn } from 'node:child_process';
import { NextResponse } from 'next/server';
import { lmStudioCli } from '@/lib/machine-paths';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const LMS = lmStudioCli();
const MODELS_URL = 'http://127.0.0.1:1234/v1/models';

function redact(text: string): string {
  return text.replace(/(api[-_]?key|token|secret|authorization)\s*[:=]\s*\S+/gi, '$1=[REDACTED]');
}

function runLmsStart(): Promise<{ code: number | null; output: string }> {
  return new Promise((resolve) => {
    const child = spawn(LMS, ['server', 'start', '--bind', '127.0.0.1'], {
      windowsHide: true,
    });
    let output = '';
    const timer = setTimeout(() => {
      try { child.kill(); } catch { /* ignore */ }
    }, 20_000);
    child.stdout.on('data', (buf) => { output += buf.toString('utf8'); });
    child.stderr.on('data', (buf) => { output += buf.toString('utf8'); });
    child.on('error', (err) => {
      clearTimeout(timer);
      resolve({ code: null, output: output + '\n' + err.message });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code, output });
    });
  });
}

async function listModelIds(): Promise<string[]> {
  const res = await fetch(MODELS_URL, { cache: 'no-store' });
  if (!res.ok) throw new Error(`無法列出模型（HTTP ${res.status}）`);
  const json = (await res.json()) as { data?: Array<{ id?: string }> };
  return (json.data || []).map((m) => m.id || '').filter(Boolean);
}

export async function POST() {
  try {
    try {
      const existing = await listModelIds();
      return NextResponse.json({ ok: true, already: true, models: existing });
    } catch {
      // server not up yet
    }

    const result = await runLmsStart();
    const text = redact(result.output);
    const success = /Success! Server is now running|already running|Server:\s*ON/i.test(text) || result.code === 0;

    try {
      const models = await listModelIds();
      return NextResponse.json({ ok: true, models });
    } catch {
      return NextResponse.json(
        {
          ok: false,
          error: success
            ? '伺服器指令已執行，但尚未能列出模型，請稍後再試測試連接'
            : '無法啟動 LM Studio 本機伺服器。請在本機執行 lms server start。',
        },
        { status: 502 },
      );
    }
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : '啟動失敗' },
      { status: 500 },
    );
  }
}
