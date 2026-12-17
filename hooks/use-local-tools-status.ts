'use client';

import { useCallback, useEffect, useState } from 'react';
import type { Mode } from '@/types/workflow';

export type LocalToolId = 'ocr' | 'transcribe' | 'diarize';

export interface LocalToolStatus {
  id: LocalToolId;
  label: string;
  model: string;
  model_dir: string;
  ready: boolean;
  reason: string;
  missing_files?: string[];
  missing_imports?: string[];
}

export interface LocalToolsStatusResponse {
  ok: boolean;
  error?: string;
  venv_python?: string;
  torch?: Record<string, unknown>;
  device?: Record<string, unknown>;
  tools?: Record<string, LocalToolStatus>;
}

export function modeToToolId(mode: Mode): LocalToolId | null {
  if (mode === 'ocr' || mode === 'transcribe' || mode === 'diarize') return mode;
  return null;
}

export function useLocalToolsStatus(toolId: LocalToolId | null) {
  const [data, setData] = useState<LocalToolsStatusResponse | null>(null);
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/local-tools/status', { cache: 'no-store' });
      const json = (await res.json()) as LocalToolsStatusResponse;
      setData(json);
    } catch (err) {
      setData({ ok: false, error: err instanceof Error ? err.message : '無法讀取本機工具狀態' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (toolId) void refresh();
  }, [toolId, refresh]);

  const tool = toolId && data?.tools ? data.tools[toolId] : undefined;
  return { data, tool, loading, refresh };
}
