'use client';

import { useMemo } from 'react';
import { useComfyUI } from '@/hooks/use-comfyui';
import {
  detectHardware,
  evaluateAllFits,
  type FitLevel,
} from '@/lib/hardware-fit';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { AlertTriangle, CheckCircle2, HelpCircle, XCircle } from 'lucide-react';

const LEVEL_STYLE: Record<FitLevel, string> = {
  suitable: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30',
  marginal: 'bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/30',
  insufficient: 'bg-destructive/15 text-destructive border-destructive/30',
  unknown: 'bg-muted text-muted-foreground border-border',
};

const LEVEL_ICON: Record<FitLevel, React.ReactNode> = {
  suitable: <CheckCircle2 className="h-3.5 w-3.5" />,
  marginal: <AlertTriangle className="h-3.5 w-3.5" />,
  insufficient: <XCircle className="h-3.5 w-3.5" />,
  unknown: <HelpCircle className="h-3.5 w-3.5" />,
};

export function HardwareFitPanel() {
  const { systemInfo, isConnected } = useComfyUI();
  const hw = useMemo(() => detectHardware(systemInfo), [systemInfo]);
  const fits = useMemo(() => (hw ? evaluateAllFits(hw) : []), [hw]);

  return (
    <Card>
      <CardHeader>
        <CardTitle>配置檢查（模型是否適合這部電腦）</CardTitle>
        <CardDescription>
          依 ComfyUI 回報的 GPU／VRAM（以及可取得時的系統記憶體），對照已收錄的需求數字。此檢查只提供判斷，不會阻止你手動選擇模型。
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        {!isConnected && (
          <p className="text-muted-foreground">尚未連上 ComfyUI，無法偵測本機 GPU。請先在上方測試連線。</p>
        )}
        {isConnected && !hw && (
          <p className="text-muted-foreground">已連線但尚未取得系統資訊。請按「測試連接」刷新。</p>
        )}
        {hw && (
          <>
            <div className="rounded-md border bg-muted/40 px-3 py-2 space-y-1">
              <p>
                <span className="text-muted-foreground">GPU：</span>
                {hw.gpuName}
              </p>
              <p>
                <span className="text-muted-foreground">VRAM：</span>
                {(hw.vramFreeBytes / 1024 ** 3).toFixed(1)} GB 可用／{hw.vramTotalGb.toFixed(1)} GB 總計
              </p>
              <p>
                <span className="text-muted-foreground">系統 RAM：</span>
                {hw.ramTotalGb != null
                  ? `${(hw.ramFreeBytes! / 1024 ** 3).toFixed(1)} GB 可用／${hw.ramTotalGb.toFixed(1)} GB 總計`
                  : '未能從 ComfyUI 讀取'}
              </p>
              {hw.comfyuiVersion && (
                <p>
                  <span className="text-muted-foreground">ComfyUI：</span>
                  {hw.comfyuiVersion}
                  {hw.os ? `（${hw.os}）` : ''}
                </p>
              )}
            </div>

            <ul className="space-y-2">
              {fits.map((f) => (
                <li key={f.requirement.id} className="rounded-md border px-3 py-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{f.requirement.label}</span>
                    <span
                      className={cn(
                        'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs',
                        LEVEL_STYLE[f.level],
                      )}
                    >
                      {LEVEL_ICON[f.level]}
                      {f.levelLabel}
                    </span>
                    {f.sourceKind === 'estimate' && (
                      <span className="text-xs text-muted-foreground">非官方推估</span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">{f.reason}</p>
                  {f.requirement.minVramGb != null && (
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      需求 VRAM：{f.requirement.minVramGb} GB
                      {f.requirement.minRamGb != null ? `；系統 RAM：${f.requirement.minRamGb} GB` : ''}
                      {f.requirement.source.url ? (
                        <>
                          {' '}
                          · 來源：
                          <a
                            className="underline underline-offset-2 hover:text-foreground"
                            href={f.requirement.source.url}
                            target="_blank"
                            rel="noreferrer"
                          >
                            {f.requirement.source.title}
                          </a>
                        </>
                      ) : null}
                    </p>
                  )}
                </li>
              ))}
            </ul>

            <p className="text-xs text-muted-foreground">
              說明：需求數字來自可核對的公開來源；標「未知」表示尚未收錄可靠數字。標「勉強」不代表一定失敗，也可能需降低解析度或啟用
              ComfyUI lowvram／offload。判斷不會鎖死選單。
            </p>
          </>
        )}
      </CardContent>
    </Card>
  );
}
