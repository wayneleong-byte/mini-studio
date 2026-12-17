import os from 'node:os';
import path from 'node:path';

/**
 * 本機工具路徑解析：優先讀環境變數，否則由目前使用者的家目錄／LOCALAPPDATA 組成。
 * 不寫死任何使用者名稱；在 PC39 未設定環境變數時，預設仍落到原本的安裝位置。
 */

function envOr(name: string, fallback: () => string): string {
  const v = process.env[name];
  return v && v.trim() ? v.trim() : fallback();
}

function home(...parts: string[]): string {
  return path.join(os.homedir(), ...parts);
}

function localAppData(...parts: string[]): string {
  const base = process.env.LOCALAPPDATA && process.env.LOCALAPPDATA.trim()
    ? process.env.LOCALAPPDATA.trim()
    : path.join(os.homedir(), 'AppData', 'Local');
  return path.join(base, ...parts);
}

const isWin = process.platform === 'win32';

/** LM Studio CLI（lms）。環境變數：LMSTUDIO_CLI */
export function lmStudioCli(): string {
  return envOr('LMSTUDIO_CLI', () => home('.lmstudio', 'bin', isWin ? 'lms.exe' : 'lms'));
}

/** Scrapling 虛擬環境 Python。環境變數：SCRAPLING_PYTHON */
export function scraplingPython(): string {
  return envOr('SCRAPLING_PYTHON', () =>
    isWin ? home('Apps', 'Scrapling', '.venv', 'Scripts', 'python.exe') : home('Apps', 'Scrapling', '.venv', 'bin', 'python'),
  );
}

/** FaceFusion 安裝目錄。環境變數：FACEFUSION_DIR */
export function facefusionDir(): string {
  return envOr('FACEFUSION_DIR', () => home('Apps', 'FaceFusion'));
}

/** FaceFusion conda 環境 Python。環境變數：FACEFUSION_PYTHON */
export function facefusionPython(): string {
  return envOr('FACEFUSION_PYTHON', () =>
    isWin ? home('.conda', 'envs', 'facefusion', 'python.exe') : home('.conda', 'envs', 'facefusion', 'bin', 'python'),
  );
}

/** 本機工具（OCR／轉錄等）虛擬環境 Python。環境變數：LOCAL_TOOLS_PYTHON */
export function localToolsPython(): string {
  return envOr('LOCAL_TOOLS_PYTHON', () =>
    isWin
      ? home('Apps', 'HuggingFace-Models', '.venv', 'Scripts', 'python.exe')
      : home('Apps', 'HuggingFace-Models', '.venv', 'bin', 'python'),
  );
}

/** 本機工具 workers 目錄。環境變數：LOCAL_TOOLS_WORKERS_DIR */
export function localToolsWorkersDir(): string {
  return envOr('LOCAL_TOOLS_WORKERS_DIR', () => home('Apps', 'HuggingFace-Models', 'workers'));
}

/** ComfyUI 共用輸出目錄。環境變數：COMFYUI_OUTPUT_DIR */
export function comfyOutputDir(): string {
  return envOr('COMFYUI_OUTPUT_DIR', () => localAppData('Comfy-Desktop', 'ComfyUI-Shared', 'output'));
}

/** ComfyUI 共用輸入目錄。環境變數：COMFYUI_INPUT_DIR */
export function comfyInputDir(): string {
  return envOr('COMFYUI_INPUT_DIR', () => localAppData('Comfy-Desktop', 'ComfyUI-Shared', 'input'));
}

/** 姿勢／服裝素材庫。環境變數：OPEN_POSE_COSTUME_ROOT */
export function poseCostumeRoot(): string {
  return envOr('OPEN_POSE_COSTUME_ROOT', () => home('Apps', 'open-pose-costume'));
}

/** ComfyUI 安裝根目錄。環境變數：COMFYUI_ROOT */
export function comfyInstallRoot(): string {
  return envOr('COMFYUI_ROOT', () => localAppData('Comfy-Desktop', 'ComfyUI-Installs', 'local-nvidia'));
}
