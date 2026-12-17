import { spawn, spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, writeFile, rm, readFile, access } from 'node:fs/promises';
import { constants as fsConstants } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { localToolsPython, localToolsWorkersDir } from '@/lib/machine-paths';

export const VENV_PY = localToolsPython();
export const WORKERS_DIR = localToolsWorkersDir();
/**
 * 原本固定使用的 GPU（PC39 的 RTX 5050）。只在本機 nvidia-smi 仍列出此 UUID 時沿用，
 * 其他電腦不會被指定這個不存在的 UUID。
 */
export const GPU0_UUID = 'GPU-29be98d3-1090-b775-df4c-3dfb01efc7a7';

let cachedPreferredPresent: boolean | undefined;

function nvidiaSmiListsUuid(uuid: string): boolean {
  if (cachedPreferredPresent !== undefined) return cachedPreferredPresent;
  let present = false;
  try {
    const r = spawnSync('nvidia-smi', ['-L'], { encoding: 'utf8', windowsHide: true, timeout: 8000 });
    present = r.status === 0 && (r.stdout || '').includes(uuid);
  } catch {
    present = false;
  }
  cachedPreferredPresent = present;
  return present;
}

/**
 * 決定本機工具 worker 的 CUDA_VISIBLE_DEVICES：
 * 1. LOCAL_TOOLS_CUDA_VISIBLE_DEVICES 已設定 → 用該值
 * 2. 否則沿用已設定的 CUDA_VISIBLE_DEVICES
 * 3. 否則若 nvidia-smi 列出 GPU0_UUID → 用 GPU0_UUID（PC39 行為不變）
 * 4. 否則回傳 null：不設定，讓該電腦使用自己的 NVIDIA GPU
 */
export function resolveLocalToolsCudaVisibleDevices(): string | null {
  const dedicated = process.env.LOCAL_TOOLS_CUDA_VISIBLE_DEVICES?.trim();
  if (dedicated) return dedicated;
  const inherited = process.env.CUDA_VISIBLE_DEVICES?.trim();
  if (inherited) return inherited;
  return nvidiaSmiListsUuid(GPU0_UUID) ? GPU0_UUID : null;
}

const TOKEN_RE = /(HF|HUGGINGFACE|HUGGING_FACE).*TOKEN/i;

export type WorkerResult = {
  code: number | null;
  stdout: string;
  stderr: string;
  timedOut: boolean;
};

let chain: Promise<unknown> = Promise.resolve();

function queueJob<T>(fn: () => Promise<T>): Promise<T> {
  const run = chain.then(fn, fn);
  chain = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

function workerEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const key of Object.keys(env)) {
    if (TOKEN_RE.test(key)) delete env[key];
  }
  env.HF_HUB_OFFLINE = '1';
  env.TRANSFORMERS_OFFLINE = '1';
  env.HF_HUB_DISABLE_TELEMETRY = '1';
  env.PYTHONUTF8 = '1';
  env.PYTHONIOENCODING = 'utf-8';
  env.PYTHONUNBUFFERED = '1';
  const cudaVisible = resolveLocalToolsCudaVisibleDevices();
  if (cudaVisible) env.CUDA_VISIBLE_DEVICES = cudaVisible;
  else delete env.CUDA_VISIBLE_DEVICES;
  env.CUDA_DEVICE_ORDER = 'PCI_BUS_ID';
  return env;
}

export async function runWorker(
  scriptName: string,
  args: string[],
  timeoutMs = 15 * 60 * 1000,
): Promise<WorkerResult> {
  const script = path.join(WORKERS_DIR, scriptName);
  await access(VENV_PY, fsConstants.X_OK).catch(async () => {
    await access(VENV_PY, fsConstants.F_OK);
  });
  await access(script, fsConstants.F_OK);

  return queueJob(
    () =>
      new Promise<WorkerResult>((resolve) => {
        const child = spawn(VENV_PY, [script, ...args], {
          env: workerEnv(),
          windowsHide: true,
          cwd: WORKERS_DIR,
        });
        let stdout = '';
        let stderr = '';
        let timedOut = false;
        const timer = setTimeout(() => {
          timedOut = true;
          child.kill();
        }, timeoutMs);
        child.stdout.on('data', (buf) => {
          stdout += buf.toString('utf8');
        });
        child.stderr.on('data', (buf) => {
          stderr += buf.toString('utf8');
        });
        child.on('error', (err) => {
          clearTimeout(timer);
          resolve({ code: null, stdout, stderr: `${stderr}\n${err.message}`, timedOut });
        });
        child.on('close', (code) => {
          clearTimeout(timer);
          resolve({ code, stdout, stderr, timedOut });
        });
      }),
  );
}

export function parseWorkerJson(stdout: string, stderr: string, result: WorkerResult): Record<string, unknown> {
  const text = stdout.trim();
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start >= 0 && end > start) {
    try {
      return JSON.parse(text.slice(start, end + 1)) as Record<string, unknown>;
    } catch {
      // fall through
    }
  }
  if (result.timedOut) {
    return { ok: false, error: '本機工具逾時，已中止（未使用 5070 Ti）' };
  }
  return {
    ok: false,
    error: stderr.trim() || text || '本機工具沒有回傳 JSON',
  };
}

export async function saveUpload(file: File, prefix: string): Promise<{ dir: string; filePath: string }> {
  const dir = await mkdtemp(path.join(os.tmpdir(), `ss-local-${prefix}-`));
  const rawName = file.name || 'upload.bin';
  const safe = rawName.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').slice(0, 180) || 'upload.bin';
  const filePath = path.join(dir, safe);
  const buf = Buffer.from(await file.arrayBuffer());
  await writeFile(filePath, buf);
  return { dir, filePath };
}

export async function cleanupDir(dir: string | undefined) {
  if (!dir) return;
  await rm(dir, { recursive: true, force: true }).catch(() => undefined);
}

export { mkdir, readFile };
