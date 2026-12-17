'use client';

import Link from 'next/link';
import { Image as ImageIcon, Images, Wand2, Clapperboard, Film, ZoomIn, ScanLine, Braces, ListTodo, Music, Box, BookOpen, LayoutGrid, FileText, Mic, Users, ScanFace, Globe, MessageSquare, PersonStanding } from 'lucide-react';
import { cn } from '@/lib/utils';
import { MODES, modeItemKey } from '@/lib/modes';
import { useSettingsStore } from '@/stores/settings-store';
import { useQueueStore, queuePendingCount } from '@/stores/queue-store';
import { SidebarComfyStatus } from '@/components/layout/sidebar-comfy-status';
import { Slider } from '@/components/ui/slider';

const ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  text2img: ImageIcon,
  img2img: Images,
  img_edit: Wand2,
  pose_costume: PersonStanding,
  text2vid: Clapperboard,
  img2vid: Film,
  img_upscale: ZoomIn,
  vid_upscale: ScanLine,
  text2music: Music,
  img23d: Box,
  ocr: FileText,
  transcribe: Mic,
  diarize: Users,
  facefusion: ScanFace,
  scrapling: Globe,
  custom: Braces,
  'character-sheet': Users,
};

export function Sidebar() {
  const currentMode = useSettingsStore((s) => s.currentMode);
  const localWorkflowId = useSettingsStore((s) => s.localWorkflowId);
  const setMode = useSettingsStore((s) => s.setMode);
  const queueTasks = useQueueStore((s) => s.tasks);
  const galleryColumns = useSettingsStore((s) => s.galleryColumns);
  const setGalleryColumns = useSettingsStore((s) => s.setGalleryColumns);

  const pendingCount = queuePendingCount(queueTasks);

  return (
    <aside className="hidden w-52 shrink-0 flex-col border-r md:flex">
      <nav className="flex-1 space-y-1 overflow-y-auto p-3">
        {MODES.map((mode, index) => {
          const Icon = ICONS[mode.icon || mode.id] || Braces;
          const active =
            currentMode === mode.id &&
            (mode.localWorkflowId || undefined) === (localWorkflowId || undefined);
          const prev = index > 0 ? MODES[index - 1] : undefined;
          const showSection = Boolean(mode.section && mode.section !== prev?.section);
          return (
            <div key={modeItemKey(mode)}>
              {showSection && mode.section === 'custom-workflows' && (
                <div className="px-3 pb-1 pt-3 text-[11px] font-medium text-muted-foreground">
                  自訂工作流
                </div>
              )}
              <button
                onClick={() => setMode(mode.id, mode.localWorkflowId)}
                title={mode.description}
                className={cn(
                  'flex w-full items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors',
                  active
                    ? 'bg-primary/10 text-primary'
                    : 'text-muted-foreground hover:bg-accent hover:text-foreground'
                )}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="text-left leading-snug">{mode.label}</span>
              </button>
            </div>
          );
        })}
      </nav>
      <SidebarComfyStatus />
      <div className="border-t px-3 py-3 space-y-2">
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <div className="flex items-center gap-2">
            <LayoutGrid className="h-3.5 w-3.5" />
            <span>畫廊每行張數</span>
          </div>
          <span className="font-mono">{galleryColumns}</span>
        </div>
        <Slider
          min={1}
          max={8}
          step={1}
          value={[galleryColumns]}
          onValueChange={([v]) => setGalleryColumns(v)}
        />
      </div>
      <div className="border-t p-3 space-y-1">
        <Link
          href="/queue"
          className="flex items-center justify-between rounded-md px-2 py-1.5 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        >
          <div className="flex items-center gap-2">
            <ListTodo className="h-3.5 w-3.5" />
            <span>生成佇列</span>
          </div>
          <span className="font-mono">{pendingCount}</span>
        </Link>
        <Link
          href="/chat"
          className="flex items-center gap-2 rounded-md px-2 py-1.5 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        >
          <MessageSquare className="h-3.5 w-3.5" />
          <span>AI 對話</span>
        </Link>
        <Link
          href="/api-docs"
          className="flex items-center gap-2 rounded-md px-2 py-1.5 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        >
          <BookOpen className="h-3.5 w-3.5" />
          <span>API 說明</span>
        </Link>
      </div>
    </aside>
  );
}
