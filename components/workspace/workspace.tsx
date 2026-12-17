'use client';

import { useEffect, useState } from 'react';
import { Header } from '@/components/layout/header';
import { Sidebar } from '@/components/layout/sidebar';
import { RightPanel } from '@/components/workspace/right-panel';
import { OutputGallery } from '@/components/gallery/output-gallery';
import { UpscaleDialog } from '@/components/workspace/upscale-dialog';
import { useGalleryStore } from '@/stores/gallery-store';
import { useHistoryStore } from '@/stores/history-store';
import { useGeneration } from '@/hooks/use-generation';
import type { MediaItem } from '@/types/workflow';
import { useSettingsStore } from '@/stores/settings-store';
import { MODES } from '@/lib/modes';

export function Workspace() {
  const [upscaleTarget, setUpscaleTarget] = useState<MediaItem | null>(null);
  const { cancelTask } = useGeneration();

  useEffect(() => {
    // 歷史記錄中僅重建真正輸出到 output 資料夾的結果（過去收集到 type=input
    // 的來源預覽會讓影片在畫廊顯示兩次，這裡一併清掉舊資料）
    const seen = new Map<string, MediaItem>();
    for (const r of useHistoryStore.getState().records) {
      for (const m of r.media ?? []) {
        if (m.type !== 'output') continue;
        if (!seen.has(m.url)) seen.set(m.url, m);
      }
    }
    useGalleryStore.getState().setItems([...seen.values()]);
  }, []);

  useEffect(() => {
    const apply = () => {
      const mode = new URLSearchParams(window.location.search).get('mode');
      if (!mode) return;
      const hit = MODES.find((item) => item.id === mode || item.key === mode);
      if (hit) useSettingsStore.getState().setMode(hit.id, hit.localWorkflowId);
    };
    const dropRemovedMode = () => {
      const current = useSettingsStore.getState().currentMode as string;
      if (!MODES.some((item) => item.id === current)) {
        useSettingsStore.getState().setMode('text2img');
      }
    };
    const run = () => {
      apply();
      dropRemovedMode();
    };
    if (useSettingsStore.persist.hasHydrated()) run();
    const unsub = useSettingsStore.persist.onFinishHydration(() => run());
    return unsub;
  }, []);

  const handleUpscale = (item: MediaItem) => {
    setUpscaleTarget(item);
  };

  return (
    <div className="flex h-screen flex-col">
      <Header />
      <div className="flex min-h-0 flex-1">
        <Sidebar />
        <main className="min-w-0 flex-1">
          <OutputGallery onUpscale={handleUpscale} onCancelTask={cancelTask} />
        </main>
        <RightPanel />
      </div>

      <UpscaleDialog target={upscaleTarget} onClose={() => setUpscaleTarget(null)} />
    </div>
  );
}

