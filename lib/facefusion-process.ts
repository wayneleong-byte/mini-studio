import { spawn, type ChildProcess } from 'node:child_process';
import net from 'node:net';
import path from 'node:path';
import { facefusionDir, facefusionPython } from '@/lib/machine-paths';

export const FACEFUSION_PORT = 7860;
export const FACEFUSION_DIR = facefusionDir();
export const FACEFUSION_PY = facefusionPython();

const SCRIPT = path.join(process.cwd(), 'scripts', 'start-facefusion-ui.py');

type Status = {
  running: boolean;
  pid?: number;
  port: number;
  owned: boolean;
  ready: boolean;
  error?: string;
};

let child: ChildProcess | null = null;
let lastError = '';

export function isPortOpen(port: number, host = '127.0.0.1'): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.connect({ port, host });
    const done = (ok: boolean) => {
      socket.removeAllListeners();
      try { socket.destroy(); } catch { /* ignore */ }
      resolve(ok);
    };
    socket.setTimeout(800);
    socket.on('connect', () => done(true));
    socket.on('timeout', () => done(false));
    socket.on('error', () => done(false));
  });
}

export async function getFaceFusionStatus(): Promise<Status> {
  const ready = await isPortOpen(FACEFUSION_PORT);
  const alive = Boolean(child && child.exitCode == null && child.pid);
  return {
    running: ready || alive,
    pid: child?.pid,
    port: FACEFUSION_PORT,
    owned: alive,
    ready,
    error: lastError || undefined,
  };
}

export async function startFaceFusion(): Promise<Status> {
  const current = await getFaceFusionStatus();
  if (current.ready) return current;
  if (child && child.exitCode == null) return current;

  lastError = '';
  child = spawn(FACEFUSION_PY, [SCRIPT], {
    cwd: FACEFUSION_DIR,
    windowsHide: true,
    env: {
      ...process.env,
      PYTHONUTF8: '1',
      PYTHONIOENCODING: 'utf-8',
      PYTHONUNBUFFERED: '1',
      GRADIO_ANALYTICS_ENABLED: '0',
      FACEFUSION_DIR,
      FACEFUSION_PORT: String(FACEFUSION_PORT),
      FACEFUSION_SERVER_NAME: '127.0.0.1',
      FACEFUSION_ROOT_PATH: '/facefusion-ui',
    },
  });
  child.stderr?.on('data', (buf) => {
    const text = buf.toString('utf8');
    if (text.toLowerCase().includes('error')) {
      lastError = text.slice(-500);
    }
  });
  child.on('exit', (code) => {
    if (code && code !== 0 && !lastError) {
      lastError = `FaceFusion 行程已結束（代碼 ${code}）`;
    }
    child = null;
  });
  child.on('error', (err) => {
    lastError = err.message;
    child = null;
  });

  const started = Date.now();
  while (Date.now() - started < 45_000) {
    if (await isPortOpen(FACEFUSION_PORT)) {
      return getFaceFusionStatus();
    }
    if (!child) break;
    await new Promise((r) => setTimeout(r, 1000));
  }
  return getFaceFusionStatus();
}

export async function stopFaceFusion(): Promise<Status> {
  if (child && child.pid) {
    try {
      child.kill();
    } catch {
      // ignore
    }
    child = null;
  }
  return getFaceFusionStatus();
}
