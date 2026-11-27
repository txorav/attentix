import React, { useState } from 'react';
import {
  AOIRegion,
  AnalysisProgressStage,
  SavedAnalysisSnapshot,
  SaliencyTensorResult,
} from '@/types/studio';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import { Separator } from '@/components/ui/separator';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import {
  Target,
  Trash2,
  RotateCw,
  Bookmark,
  ChevronRight,
  Edit2,
  Check,
  Download,
  Activity,
  Sparkles,
  GitCompare,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';

interface StudioMetricsRailProps {
  analysis: SaliencyTensorResult | null;
  isAnalyzing?: boolean;
  analysisProgress?: AnalysisProgressStage | null;
  aois: AOIRegion[];
  onSelectAoi: (id: string | null) => void;
  selectedAoiId: string | null;
  onDeleteAoi: (id: string) => void;
  onRenameAoi?: (id: string, newLabel: string) => void;
  onAutoDetectAois?: () => void;
  onCloseMobile?: () => void;
  savedSnapshots?: SavedAnalysisSnapshot[];
  onRepeatAnalysis?: (url?: string) => void;
  onSaveSnapshot?: (notes?: string) => void;
  onRestoreSnapshot?: (snapshot: SavedAnalysisSnapshot) => void;
  onDeleteSnapshot?: (id: string) => void;
  onCompareSnapshot?: (snapshotId: string) => void;
  embeddedInSheet?: boolean;
}

export const StudioMetricsRail: React.FC<StudioMetricsRailProps> = ({
  analysis,
  isAnalyzing = false,
  analysisProgress = null,
  aois,
  onSelectAoi,
  selectedAoiId,
  onDeleteAoi,
  onRenameAoi,
  onAutoDetectAois,
  savedSnapshots = [],
  onRepeatAnalysis,
  onSaveSnapshot,
  onRestoreSnapshot,
  onDeleteSnapshot,
  onCompareSnapshot,
  embeddedInSheet = false,
}) => {
  const [editingAoiId, setEditingAoiId] = useState<string | null>(null);
  const [editAoiLabel, setEditAoiLabel] = useState('');

  const handleStartRename = (e: React.MouseEvent, aoi: AOIRegion) => {
    e.stopPropagation();
    setEditingAoiId(aoi.id);
    setEditAoiLabel(aoi.label);
  };

  const handleCommitRename = (e: React.FormEvent, id: string) => {
    e.preventDefault();
    if (editAoiLabel.trim() && onRenameAoi) {
      onRenameAoi(id, editAoiLabel.trim());
    }
    setEditingAoiId(null);
  };

  const wrapperClass = cn(
    'flex flex-col h-full w-full overflow-hidden bg-card text-card-foreground select-none',
    !embeddedInSheet && 'lg:w-[340px] border-l border-border'
  );

  // Loading Skeleton State (when no prior analysis exists yet)
  if (!analysis) {
    return (
      <aside className={wrapperClass}>
        <div className="px-4 py-3.5 border-b border-border flex items-center justify-between gap-2">
          <h2 className="text-xs font-semibold text-foreground">Cognitive Diagnostics</h2>
          {isAnalyzing && (
            <span className="text-[11px] text-primary font-mono truncate">
              {analysisProgress?.stage || 'Computing...'}
            </span>
          )}
        </div>

        {isAnalyzing ? (
          <div className="p-4 space-y-5">
            {analysisProgress && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                  <span className="truncate">{analysisProgress.detail || analysisProgress.stage}</span>
                  <span className="font-mono tabular-nums">{analysisProgress.progress}%</span>
                </div>
                <Progress value={analysisProgress.progress} className="h-1.5" />
              </div>
            )}
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Skeleton className="h-3.5 w-20" />
                <Skeleton className="h-8 w-16" />
                <Skeleton className="h-1.5 w-full" />
              </div>
              <div className="space-y-2">
                <Skeleton className="h-3.5 w-24" />
                <Skeleton className="h-8 w-16" />
                <Skeleton className="h-1.5 w-full" />
              </div>
            </div>
            <Separator />
            <div className="space-y-3">
              <Skeleton className="h-3.5 w-32" />
              <Skeleton className="h-6 w-full" />
              <Skeleton className="h-6 w-full" />
              <Skeleton className="h-6 w-full" />
            </div>
            <Separator />
            <div className="space-y-2">
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-16 w-full" />
            </div>
          </div>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center p-6 text-center">
            <Activity className="h-8 w-8 text-muted-foreground/40 mb-3" />
            <p className="text-sm font-medium text-foreground">No active analysis</p>
            <p className="text-xs text-muted-foreground mt-1 max-w-[220px]">
              Upload an image, capture a URL, or select a procedural benchmark to compute attention metrics.
            </p>
          </div>
        )}
      </aside>
    );
  }

  const clarityScore = analysis.clarityScore;
  const cognitiveLoad = analysis.cognitiveLoadScore;

  const clarityStatus =
    clarityScore >= 75
      ? { label: 'Optimal hierarchy', textClass: 'text-emerald-600 dark:text-emerald-400', barClass: 'bg-emerald-500' }
      : clarityScore >= 50
      ? { label: 'Moderate hierarchy', textClass: 'text-amber-600 dark:text-amber-400', barClass: 'bg-amber-500' }
      : { label: 'Visual clutter warning', textClass: 'text-rose-600 dark:text-rose-400', barClass: 'bg-rose-500' };

  const loadStatus =
    cognitiveLoad <= 40
      ? { label: 'Low friction', textClass: 'text-emerald-600 dark:text-emerald-400', barClass: 'bg-emerald-500' }
      : cognitiveLoad <= 70
      ? { label: 'Moderate friction', textClass: 'text-amber-600 dark:text-amber-400', barClass: 'bg-amber-500' }
      : { label: 'High cognitive load', textClass: 'text-rose-600 dark:text-rose-400', barClass: 'bg-rose-500' };

  const bundleName =
    analysis.modelTier === 'deep_ensemble'
      ? 'max'
      : analysis.modelTier === 'fast_browser'
      ? 'fast'
      : analysis.modelTier === 'hybrid'
      ? 'high'
      : analysis.modelTier ?? 'high';

  return (
    <aside className={wrapperClass}>
      {/* Top Diagnostic Summary */}
      <div className="px-4 py-3.5 space-y-4 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <h2 className="text-xs font-semibold text-foreground truncate">Cognitive Diagnostics</h2>
            <span className="text-[11px] font-mono text-muted-foreground tabular-nums shrink-0">
              {analysis.computeTimeMs ?? 24} ms
            </span>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {onSaveSnapshot && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 text-muted-foreground hover:text-foreground"
                    onClick={() => {
                      onSaveSnapshot();
                      toast.success('Snapshot saved to history');
                    }}
                  >
                    <Bookmark className="h-3.5 w-3.5" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>Save analysis snapshot</TooltipContent>
              </Tooltip>
            )}

            {onRepeatAnalysis && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 text-muted-foreground hover:text-foreground"
                    onClick={() => onRepeatAnalysis()}
                    disabled={isAnalyzing}
                  >
                    <RotateCw className={cn('h-3.5 w-3.5', isAnalyzing && 'animate-spin text-primary')} />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>Re-run analysis</TooltipContent>
              </Tooltip>
            )}
          </div>
        </div>

        {isAnalyzing && analysisProgress && (
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px] text-muted-foreground">
              <span className="truncate">{analysisProgress.stage}</span>
              <span className="font-mono tabular-nums">{analysisProgress.progress}%</span>
            </div>
            <Progress value={analysisProgress.progress} className="h-1" />
          </div>
        )}

        {/* Primary KPI Pair (Clean unboxed hairline layout) */}
        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <div className="text-xs text-muted-foreground">Clarity Score</div>
            <div className="flex items-baseline gap-0.5">
              <span className="text-2xl font-semibold font-mono tabular-nums text-foreground">
                {clarityScore}
              </span>
              <span className="text-xs font-mono text-muted-foreground">%</span>
            </div>
            <Progress value={clarityScore} indicatorClassName={clarityStatus.barClass} className="h-1.5" />
            <div className={cn('text-[11px] font-medium truncate', clarityStatus.textClass)}>
              {clarityStatus.label}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="text-xs text-muted-foreground">Cognitive Load</div>
            <div className="flex items-baseline gap-0.5">
              <span className="text-2xl font-semibold font-mono tabular-nums text-foreground">
                {cognitiveLoad}
              </span>
              <span className="text-xs font-mono text-muted-foreground">%</span>
            </div>
            <Progress value={cognitiveLoad} indicatorClassName={loadStatus.barClass} className="h-1.5" />
            <div className={cn('text-[11px] font-medium truncate', loadStatus.textClass)}>
              {loadStatus.label}
            </div>
          </div>
        </div>

        <Separator />

        {/* Tri-Factor Breakdown */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-foreground">Load Breakdown</span>
            <span className="text-[11px] font-mono text-muted-foreground tabular-nums">
              {cognitiveLoad}% total
            </span>
          </div>

          <div className="space-y-2">
            {[
              {
                label: 'Color & Chroma',
                value: analysis.colorLoadScore ?? 0,
                barClass: 'bg-amber-500',
              },
              {
                label: 'Shape & Contours',
                value: analysis.shapeLoadScore ?? 0,
                barClass: 'bg-sky-500',
              },
              {
                label: 'Text & Typography',
                value: analysis.textLoadScore ?? 0,
                barClass: 'bg-rose-500',
              },
            ].map((item) => (
              <div key={item.label} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-muted-foreground">{item.label}</span>
                  <span className="font-mono text-[11px] tabular-nums text-foreground font-medium">
                    {item.value}%
                  </span>
                </div>
                <Progress value={item.value} indicatorClassName={item.barClass} className="h-1.5" />
              </div>
            ))}
          </div>
        </div>
      </div>

      <Separator />

      {/* Detail Tabs */}
      <Tabs defaultValue="aois" className="flex-1 min-h-0 flex flex-col">
        <div className="px-4 pt-3 shrink-0">
          <TabsList className="grid w-full grid-cols-4 h-9">
            <TabsTrigger value="aois" className="text-[11px] px-1 tabular-nums">
              AOIs ({aois.length})
            </TabsTrigger>
            <TabsTrigger value="fixations" className="text-[11px] px-1 tabular-nums">
              Gaze ({analysis.fixations.length})
            </TabsTrigger>
            <TabsTrigger value="diagnostics" className="text-[11px] px-1">
              Stats
            </TabsTrigger>
            <TabsTrigger value="history" className="text-[11px] px-1 tabular-nums">
              Saved ({savedSnapshots.length})
            </TabsTrigger>
          </TabsList>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto px-4 py-3">
          {/* TAB 1: AOIs */}
          <TabsContent value="aois" className="mt-0 space-y-2.5">
            {onAutoDetectAois && Array.isArray(analysis.aoi) && analysis.aoi.length > 0 && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="w-full h-8 text-xs gap-1.5"
                onClick={onAutoDetectAois}
              >
                <Sparkles className="h-3.5 w-3.5 text-primary" />
                <span>Auto-Detect Top Focal Regions ({Math.min(5, analysis.aoi.length)})</span>
              </Button>
            )}

            {aois.length === 0 ? (
              <div className="py-8 text-center space-y-2">
                <Target className="h-6 w-6 mx-auto text-muted-foreground/40" />
                <p className="text-xs font-medium text-foreground">No Areas of Interest</p>
                <p className="text-xs text-muted-foreground max-w-[220px] mx-auto leading-relaxed">
                  Drag on the canvas with the rectangle tool, or auto-detect the highest-salience zones above.
                </p>
              </div>
            ) : (
              aois.map((aoi, idx) => {
                const isSelected = aoi.id === selectedAoiId;
                const isEditing = editingAoiId === aoi.id;
                return (
                  <div
                    key={aoi.id}
                    onClick={() => !isEditing && onSelectAoi(isSelected ? null : aoi.id)}
                    className={cn(
                      'rounded-lg border p-3 transition-colors cursor-pointer',
                      isSelected
                        ? 'border-primary bg-primary/5'
                        : 'border-border bg-background hover:bg-accent/40'
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      {isEditing ? (
                        <form
                          onSubmit={(e) => handleCommitRename(e, aoi.id)}
                          onClick={(e) => e.stopPropagation()}
                          className="flex items-center gap-1.5 flex-1"
                        >
                          <Input
                            value={editAoiLabel}
                            onChange={(e) => setEditAoiLabel(e.target.value)}
                            className="h-8 text-xs"
                            autoFocus
                          />
                          <Button type="submit" size="icon" className="h-8 w-8 shrink-0">
                            <Check className="h-3.5 w-3.5" />
                          </Button>
                        </form>
                      ) : (
                        <>
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="h-2.5 w-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: aoi.color }}
                            />
                            <span className="text-xs font-semibold text-foreground truncate">
                              {aoi.label}
                            </span>
                            {aoi.semanticTag && (
                              <span className="text-[11px] text-muted-foreground shrink-0">
                                · {aoi.semanticTag}
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-0.5 shrink-0">
                            {onRenameAoi && (
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7 text-muted-foreground hover:text-foreground"
                                onClick={(e) => handleStartRename(e, aoi)}
                                title="Rename AOI"
                              >
                                <Edit2 className="h-3 w-3" />
                              </Button>
                            )}
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 text-muted-foreground hover:text-destructive"
                              onClick={(e) => {
                                e.stopPropagation();
                                onDeleteAoi(aoi.id);
                              }}
                              title="Delete AOI"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </>
                      )}
                    </div>

                    <div className="grid grid-cols-3 gap-2 mt-2.5 pt-2.5 border-t border-border/60 font-mono tabular-nums">
                      <div>
                        <span className="block text-[10px] font-sans text-muted-foreground">Attention</span>
                        <span className="text-xs font-semibold text-primary">{aoi.shareOfAttention}%</span>
                      </div>
                      <div>
                        <span className="block text-[10px] font-sans text-muted-foreground">Lift</span>
                        <span className="text-xs font-medium text-foreground">{aoi.noticeability}x</span>
                      </div>
                      <div>
                        <span className="block text-[10px] font-sans text-muted-foreground">Rank</span>
                        <span className="text-xs text-muted-foreground">#{idx + 1}</span>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </TabsContent>

          {/* TAB 2: Predicted Gaze Fixations */}
          <TabsContent value="fixations" className="mt-0">
            {analysis.fixations.length === 0 ? (
              <div className="py-10 text-center text-xs text-muted-foreground">
                No dominant fixations detected on this canvas.
              </div>
            ) : (
              <div className="divide-y divide-border/70 border border-border rounded-lg overflow-hidden bg-background">
                {analysis.fixations.map((f) => (
                  <div
                    key={f.order}
                    className="flex items-center justify-between px-3 py-2.5 text-xs font-mono tabular-nums"
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-primary/15 text-primary text-[11px] font-semibold">
                        {f.order}
                      </span>
                      <span className="text-foreground">
                        ({f.x}, {f.y})
                      </span>
                    </div>
                    <div className="flex items-center gap-2 font-sans text-[11px]">
                      <span className="text-muted-foreground capitalize">
                        {f.confidence || 'predicted'}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </TabsContent>

          {/* TAB 3: Statistical Quantiles & Architecture */}
          <TabsContent value="diagnostics" className="mt-0 space-y-4">
            {analysis.quantiles && (
              <div className="space-y-2">
                <h3 className="text-xs font-medium text-foreground">Saliency Distribution</h3>
                <div className="grid grid-cols-3 gap-2 font-mono tabular-nums">
                  {[
                    { label: 'p50', val: analysis.quantiles.p50 },
                    { label: 'p75', val: analysis.quantiles.p75 },
                    { label: 'p90', val: analysis.quantiles.p90 },
                    { label: 'p95', val: analysis.quantiles.p95 },
                    { label: 'p99', val: analysis.quantiles.p99 },
                    { label: 'Max', val: analysis.quantiles.max, accent: true },
                  ].map((q) => (
                    <div
                      key={q.label}
                      className="rounded-md border border-border bg-background px-2.5 py-2"
                    >
                      <span className="block text-[10px] font-sans text-muted-foreground">{q.label}</span>
                      <span
                        className={cn(
                          'text-xs font-semibold',
                          q.accent ? 'text-primary' : 'text-foreground'
                        )}
                      >
                        {q.val}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <Separator />

            <div className="space-y-2">
              <h3 className="text-xs font-medium text-foreground">Active Pipeline</h3>
              <dl className="divide-y divide-border/60 rounded-lg border border-border bg-background text-xs">
                <div className="flex items-center justify-between px-3 py-2">
                  <dt className="text-muted-foreground">Model Tier</dt>
                  <dd className="font-mono font-medium text-foreground capitalize">
                    {analysis.modelTier ?? 'high'}
                  </dd>
                </div>
                <div className="flex items-center justify-between px-3 py-2">
                  <dt className="text-muted-foreground">Reading Prior</dt>
                  <dd className="font-mono text-foreground">
                    {analysis.scriptDirection === 'rtl' ? 'RTL (Top-Right)' : 'LTR (Top-Left)'}
                  </dd>
                </div>
                <div className="flex items-center justify-between px-3 py-2">
                  <dt className="text-muted-foreground">Viewing Window</dt>
                  <dd className="font-mono tabular-nums text-foreground">
                    {analysis.viewingDuration === '60s' || analysis.viewingDuration === '1m'
                      ? '60s'
                      : analysis.viewingDuration ?? '3s'}
                  </dd>
                </div>
                <div className="flex items-center justify-between px-3 py-2">
                  <dt className="text-muted-foreground">Working Grid</dt>
                  <dd className="font-mono tabular-nums text-foreground">
                    {analysis.hardwareProfile?.workResolution ??
                      `${analysis.image?.workW ?? 640}×${analysis.image?.workH ?? 480}`}
                  </dd>
                </div>
                <div className="flex items-center justify-between px-3 py-2">
                  <dt className="text-muted-foreground">Execution</dt>
                  <dd className="font-mono text-foreground text-right truncate max-w-[180px]">
                    {analysis.hardwareProfile?.cacheHit
                      ? 'LRU Cache (<1 ms)'
                      : analysis.hardwareProfile?.provider ??
                        (analysis.modelTier === 'low' ? 'CPU Scalar Math' : 'SIMD / WebGPU')}
                  </dd>
                </div>
                {analysis.hardwareProfile?.resolvedModel && (
                  <div className="flex items-center justify-between px-3 py-2">
                    <dt className="text-muted-foreground">Weights</dt>
                    <dd className="font-mono text-foreground text-right truncate max-w-[180px]">
                      {analysis.hardwareProfile.resolvedModel}
                    </dd>
                  </div>
                )}
              </dl>

              {analysis.modelTier !== 'low' && analysis.modelTier !== 'hand_crafted' && (
                <Button variant="outline" size="sm" className="w-full h-9 gap-2 text-xs" asChild>
                  <a href={`/models/attentix_${bundleName}.attentix`} download>
                    <Download className="h-3.5 w-3.5" />
                    <span>Download .attentix Model Bundle</span>
                  </a>
                </Button>
              )}
            </div>
          </TabsContent>

          {/* TAB 4: Saved Analysis History */}
          <TabsContent value="history" className="mt-0 space-y-3">
            {onSaveSnapshot && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="w-full h-9 gap-1.5 text-xs"
                onClick={() => {
                  onSaveSnapshot();
                  toast.success('Current analysis saved to history');
                }}
              >
                <Bookmark className="h-3.5 w-3.5" />
                <span>Save Current Snapshot</span>
              </Button>
            )}

            {savedSnapshots.length === 0 ? (
              <div className="py-8 text-center space-y-1.5">
                <Bookmark className="h-6 w-6 mx-auto text-muted-foreground/40" />
                <p className="text-xs font-medium text-foreground">No saved snapshots</p>
                <p className="text-xs text-muted-foreground max-w-[220px] mx-auto leading-relaxed">
                  Save snapshots to compare clarity, cognitive load, and fixation shifts across iterations.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {savedSnapshots.map((snap) => (
                  <div
                    key={snap.id}
                    className="rounded-lg border border-border bg-background p-3 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-foreground truncate">
                          {snap.pageTitle || 'Analysis Snapshot'}
                        </div>
                        <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                          <span className="capitalize">{snap.viewport || 'desktop'}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            {new Date(snap.timestamp).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-0.5 shrink-0">
                        {onRepeatAnalysis && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7 text-muted-foreground hover:text-foreground"
                            onClick={() => onRepeatAnalysis(snap.url)}
                            disabled={isAnalyzing}
                            title="Re-run analysis"
                          >
                            <RotateCw className={cn('h-3.5 w-3.5', isAnalyzing && 'animate-spin')} />
                          </Button>
                        )}
                        {onDeleteSnapshot && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7 text-muted-foreground hover:text-destructive"
                            onClick={() => onDeleteSnapshot(snap.id)}
                            title="Delete snapshot"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2 pt-2 border-t border-border/60 font-mono tabular-nums">
                      <div>
                        <span className="block text-[10px] font-sans text-muted-foreground">Clarity</span>
                        <span className="text-xs font-semibold text-primary">{snap.clarityScore}%</span>
                      </div>
                      <div>
                        <span className="block text-[10px] font-sans text-muted-foreground">Load</span>
                        <span className="text-xs font-semibold text-foreground">{snap.cognitiveLoadScore}%</span>
                      </div>
                      <div>
                        <span className="block text-[10px] font-sans text-muted-foreground">AOIs</span>
                        <span className="text-xs text-foreground">{snap.aoiCount}</span>
                      </div>
                    </div>

                    {snap.aiInsights && snap.aiInsights.length > 0 && (
                      <p className="text-[11px] text-muted-foreground leading-relaxed">
                        {snap.aiInsights[0]}
                      </p>
                    )}

                    {(onRestoreSnapshot || onCompareSnapshot) && (
                      <div className="grid grid-cols-2 gap-1.5">
                        {onRestoreSnapshot && (
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            className="h-8 text-xs justify-between px-2.5"
                            onClick={() => {
                              onRestoreSnapshot(snap);
                              toast.success('Restored snapshot view');
                            }}
                          >
                            <span>Restore</span>
                            <ChevronRight className="h-3.5 w-3.5" />
                          </Button>
                        )}
                        {onCompareSnapshot && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-8 text-xs gap-1.5 px-2.5"
                            onClick={() => onCompareSnapshot(snap.id)}
                          >
                            <GitCompare className="h-3.5 w-3.5 text-primary" />
                            <span>Compare</span>
                          </Button>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </TabsContent>
        </div>
      </Tabs>
    </aside>
  );
};
