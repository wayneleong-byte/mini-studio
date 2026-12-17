'use client';

import { useEffect, useMemo, useState } from 'react';
import { useComfyUI } from '@/hooks/use-comfyui';
import { useSettingsStore } from '@/stores/settings-store';
import { useGenerationStore } from '@/stores/generation-store';
import type { GenerationParams, Mode } from '@/types/workflow';
import {
  evaluateReadiness,
  getCachedModelIndex,
  loadModelIndex,
  requiredFilesFor,
  type Readiness,
} from '@/lib/model-availability';

export function useModelAvailability(mode?: Mode, params?: Partial<GenerationParams>) {
  const { isConnected } = useComfyUI();
  const host = useSettingsStore((s) => s.comfyuiHost);
  const authHeader = useSettingsStore((s) => s.authHeader);
  const storeMode = useSettingsStore((s) => s.currentMode);
  const storeParams = useGenerationStore((s) => s.params);
  const [loaded, setLoaded] = useState(() => !!getCachedModelIndex());

  useEffect(() => {
    if (!isConnected || !host) return;
    let cancelled = false;
    loadModelIndex(host, authHeader).then(() => {
      if (!cancelled) setLoaded(true);
    });
    return () => {
      cancelled = true;
    };
  }, [isConnected, host, authHeader]);

  const resolvedMode = mode ?? storeMode;
  const resolvedParams = params ?? storeParams;
  const readiness: Readiness = useMemo(() => {
    const index = getCachedModelIndex();
    if (!index) return { ready: true, missing: [] };
    return evaluateReadiness(index, requiredFilesFor(resolvedMode, resolvedParams));
  }, [loaded, resolvedMode, resolvedParams]);

  return { loaded, readiness, isConnected };
}
