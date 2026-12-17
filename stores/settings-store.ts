import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Mode } from '@/types/workflow';
import { getItem, setItem } from '@/lib/storage';

interface SettingsState {
  comfyuiHost: string;
  authHeader?: string;
  theme: 'light' | 'dark' | 'system';
  currentMode: Mode;
  /** 側欄自訂工作流捷徑的 group::rel；一般模式或「自定義」總項為 undefined。 */
  localWorkflowId?: string;
  llmBaseUrl: string;
  llmApiKey?: string;
  llmModel: string;
  /** 畫廊每行顯示的媒體數（1–8） */
  galleryColumns: number;
  setHost: (host: string) => void;
  setAuthHeader: (header?: string) => void;
  setTheme: (theme: 'light' | 'dark' | 'system') => void;
  setMode: (mode: Mode, localWorkflowId?: string) => void;
  setLlmBaseUrl: (baseUrl: string) => void;
  setLlmApiKey: (apiKey?: string) => void;
  setLlmModel: (model: string) => void;
  setGalleryColumns: (columns: number) => void;
}

export const DEFAULT_HOST = 'http://127.0.0.1:8188';
export const DEFAULT_LLM_MODEL = 'qwen3.8-27b-uncensored';
export const DEFAULT_LLM_BASE_URL = 'http://127.0.0.1:1234/v1';

/**
 * 環境變數指定的 ComfyUI 位址（可選）：`NEXT_PUBLIC_COMFYUI_HOST` 會內聯到前端、
 * 也可在伺服器端讀取；`COMFYUI_HOST` 僅伺服器端（OpenAI 相容層）可見。
 * 有設定時必須勝出，不可被區網 origin 改寫成 hostname:8188。
 */
function envHost(): string | undefined {
  const raw = process.env.NEXT_PUBLIC_COMFYUI_HOST || process.env.COMFYUI_HOST;
  return raw ? raw.replace(/\/+$/, '') : undefined;
}

function isLanComfyPort(host?: string): boolean {
  if (!host) return false;
  try {
    const u = new URL(host);
    const port = u.port || (u.protocol === 'https:' ? '443' : '80');
    if (port !== '8188') return false;
    const h = u.hostname;
    return h !== '127.0.0.1' && h !== 'localhost' && h !== '::1';
  } catch {
    return false;
  }
}

export function getDefaultHost(): string {
  const fromEnv = envHost();
  if (fromEnv) return fromEnv;
  // Comfy 只聽 127.0.0.1:8188；瀏覽器應走同源代理，不要推成 LAN:8188。
  return DEFAULT_HOST;
}

/** 瀏覽器無法直連 127.0.0.1:1234（區網開頁時），由 Mini Studio 伺服器代轉。請勿改成區網 IP。 */
export function getDefaultLlmBaseUrl(): string {
  return DEFAULT_LLM_BASE_URL;
}

function isLegacyOllamaConfig(baseUrl?: string, model?: string): boolean {
  const base = baseUrl || '';
  const name = model || '';
  if (!base) return true;
  if (/:11434(?:\/|$)/.test(base)) return true;
  if (/^qwen3-vl/i.test(name)) return true;
  return false;
}

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      comfyuiHost: getDefaultHost(),
      theme: 'system',
      currentMode: 'text2img',
      localWorkflowId: undefined,
      llmBaseUrl: getDefaultLlmBaseUrl(),
      llmApiKey: undefined,
      llmModel: DEFAULT_LLM_MODEL,
      galleryColumns: 4,
      setHost: (comfyuiHost) => set({ comfyuiHost }),
      setAuthHeader: (authHeader) => set({ authHeader }),
      setTheme: (theme) => set({ theme }),
      setMode: (currentMode, localWorkflowId) =>
        set({
          currentMode,
          localWorkflowId: currentMode === 'custom' ? localWorkflowId || undefined : undefined,
        }),
      setLlmBaseUrl: (llmBaseUrl) => set({ llmBaseUrl }),
      setLlmApiKey: (llmApiKey) => set({ llmApiKey }),
      setLlmModel: (llmModel) => set({ llmModel }),
      setGalleryColumns: (galleryColumns) =>
        set({ galleryColumns: Math.min(8, Math.max(1, Math.round(galleryColumns))) }),
    }),
    {
      name: 'super-studio-settings',
      version: 4,
      migrate: (persistedState: unknown) => {
        const s = persistedState as { comfyuiHost?: string; llmModel?: string; llmBaseUrl?: string };
        const migrated: Record<string, unknown> = { ...(s as object) };
        const fromEnv = envHost();
        if (fromEnv) {
          migrated.comfyuiHost = fromEnv;
        } else if (isLanComfyPort(s?.comfyuiHost)) {
          migrated.comfyuiHost = DEFAULT_HOST;
        } else if (!s?.comfyuiHost) {
          migrated.comfyuiHost = DEFAULT_HOST;
        }
        if (isLegacyOllamaConfig(s?.llmBaseUrl, s?.llmModel)) {
          migrated.llmBaseUrl = DEFAULT_LLM_BASE_URL;
          migrated.llmModel = DEFAULT_LLM_MODEL;
        }
        return migrated;
      },
      partialize: (s) => ({
        comfyuiHost: s.comfyuiHost,
        theme: s.theme,
        currentMode: s.currentMode,
        localWorkflowId: s.localWorkflowId,
        llmBaseUrl: s.llmBaseUrl,
        llmApiKey: s.llmApiKey,
        llmModel: s.llmModel,
        galleryColumns: s.galleryColumns,
      }),
    }
  )
);

export { getItem, setItem };
