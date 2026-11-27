import React, { useEffect, useState } from 'react';
import { ColormapTheme, LayerInspectorId, VisualMode, ViewingDuration } from '@/types/studio';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import {
  Flame,
  Eye,
  Footprints,
  Columns,
  Image as ImageIcon,
  Play,
  Pause,
  RotateCcw,
  Layers,
  Globe,
  RotateCw,
} from 'lucide-react';
import { cn } from '@/lib/utils';

export interface StudioControlsRailProps {
  visualMode: VisualMode;
  onChangeVisualMode: (mode: VisualMode) => void;
  activeLayer?: LayerInspectorId;
  onChangeActiveLayer?: (layer: LayerInspectorId) => void;
  colormapTheme: ColormapTheme;
  onChangeColormapTheme: (theme: ColormapTheme) => void;
  heatmapOpacity: number;
  onChangeHeatmapOpacity: (val: number) => void;
  fogThreshold: number;
  onChangeFogThreshold: (val: number) => void;
  splitPosition: number;
  onChangeSplitPosition: (val: number) => void;
  scrubberTimeSec: number;
  onChangeScrubberTimeSec: (val: number) => void;
  viewingDuration?: ViewingDuration;
  showScanpathOverlay?: boolean;
  onToggleScanpathOverlay?: (show: boolean) => void;
  showAoiOverlay?: boolean;
  onToggleAoiOverlay?: (show: boolean) => void;
  showContours?: boolean;
  onChangeShowContours?: (val: boolean) => void;
  isWebsiteProject?: boolean;
  isWebsiteMode?: boolean;
  onToggleWebsiteMode?: (val: boolean) => void;
  onRepeatAnalysis?: () => void;
  isAnalyzing?: boolean;
  layout?: 'bar' | 'sheet';
}

const LAYER_OPTIONS: { id: LayerInspectorId; label: string; desc: string }[] = [
  { id: 'none', label: 'All Signals (Fused)', desc: 'Full calibrated attention heatmap' },
  { id: 'learned', label: 'Learned Neural (AI)', desc: 'MobileNetV3-ASPP deep stream' },
  { id: 'contrast', label: 'Luminance Contrast', desc: 'Multi-scale center-surround' },
  { id: 'saturation', label: 'Chroma Pop-Out', desc: 'Local saturation vs surround' },
  { id: 'rarity', label: 'Color Rarity', desc: '384-bin CIE Lab uniqueness' },
  { id: 'cluster', label: 'Cluster Mass', desc: 'Compactness & CTA prominence' },
  { id: 'text', label: 'Typography & Text', desc: 'Stroke reversal density' },
  { id: 'shape', label: 'Shape & Contours', desc: 'Sobel edge orientation entropy' },
  { id: 'faces', label: 'Faces & Skin', desc: 'Facial & portrait boost' },
];

const VIEW_MODES: { id: VisualMode; label: string; shortLabel: string; icon: typeof Flame }[] = [
  { id: 'heatmap', label: 'Heatmap', shortLabel: 'Heatmap', icon: Flame },
  { id: 'fog_of_war', label: 'Fog-of-War', shortLabel: 'Fog', icon: Eye },
  { id: 'split_ab', label: 'Split Compare', shortLabel: 'Split', icon: Columns },
  { id: 'original', label: 'Original', shortLabel: 'Original', icon: ImageIcon },
];

const COLORMAPS: { id: ColormapTheme; label: string; swatch: string }[] = [
  {
    id: 'turbo',
    label: 'Turbo',
    swatch: 'linear-gradient(to right, #30123b, #28bceb, #a4fc3c, #fb7e21, #7a0403)',
  },
  {
    id: 'thermal',
    label: 'Thermal',
    swatch: 'linear-gradient(to right, #002080, #00b4ff, #00e676, #ffe600, #ff5a00, #ff0f0f)',
  },
  {
    id: 'inferno',
    label: 'Inferno',
    swatch: 'linear-gradient(to right, #0a0723, #84206b, #e55c30, #fcffa4)',
  },
  {
    id: 'viridis',
    label: 'Viridis',
    swatch: 'linear-gradient(to right, #440154, #31688e, #35b779, #fde725)',
  },
  {
    id: 'magma',
    label: 'Magma',
    swatch: 'linear-gradient(to right, #000004, #51127c, #b73779, #fb8861, #fcfdbf)',
  },
];

export const StudioControlsRail: React.FC<StudioControlsRailProps> = ({
  visualMode,
  onChangeVisualMode,
  activeLayer = 'none',
  onChangeActiveLayer,
  colormapTheme,
  onChangeColormapTheme,
  heatmapOpacity,
  onChangeHeatmapOpacity,
  fogThreshold,
  onChangeFogThreshold,
  splitPosition,
  onChangeSplitPosition,
  scrubberTimeSec,
  onChangeScrubberTimeSec,
  viewingDuration = '3s',
  showScanpathOverlay = true,
  onToggleScanpathOverlay,
  showAoiOverlay = true,
  onToggleAoiOverlay,
  showContours = true,
  onChangeShowContours,
  isWebsiteProject = false,
  isWebsiteMode = false,
  onToggleWebsiteMode,
  onRepeatAnalysis,
  isAnalyzing = false,
  layout = 'bar',
}) => {
  const [isPlayingGaze, setIsPlayingGaze] = useState(false);

  const maxDurationSec = (() => {
    if (viewingDuration === '1s') return 1.0;
    if (viewingDuration === '3s') return 3.0;
    if (viewingDuration === '5s') return 5.0;
    if (viewingDuration === '7s') return 7.0;
    if (viewingDuration === '15s') return 15.0;
    if (viewingDuration === '30s') return 30.0;
    if (viewingDuration === '60s' || viewingDuration === '1m') return 60.0;
    return 5.0;
  })();

  useEffect(() => {
    let animId: number;
    let lastStamp: number | null = null;

    if (isPlayingGaze) {
      const speedMult = maxDurationSec >= 30 ? 4.0 : maxDurationSec >= 15 ? 2.5 : 1.5;

      const step = (now: number) => {
        if (lastStamp !== null) {
          const delta = (now - lastStamp) / 1000;
          const nextVal = Math.min(maxDurationSec, scrubberTimeSec + delta * speedMult);
          onChangeScrubberTimeSec(nextVal);
          if (nextVal >= maxDurationSec) {
            setIsPlayingGaze(false);
            return;
          }
        }
        lastStamp = now;
        animId = requestAnimationFrame(step);
      };
      animId = requestAnimationFrame(step);
    }

    return () => cancelAnimationFrame(animId);
  }, [isPlayingGaze, scrubberTimeSec, maxDurationSec, onChangeScrubberTimeSec]);

  const clampedTime = Math.min(maxDurationSec, scrubberTimeSec);

  // Mobile Bottom Sheet Layout
  if (layout === 'sheet') {
    return (
      <div className="space-y-6 pb-6">
        {/* Website Live Mode & Refresh */}
        {(isWebsiteProject || onRepeatAnalysis) && (
          <div className="flex items-center gap-2">
            {isWebsiteProject && onToggleWebsiteMode && (
              <Button
                variant={isWebsiteMode ? 'default' : 'outline'}
                onClick={() => onToggleWebsiteMode(!isWebsiteMode)}
                className="flex-1 h-11 gap-2"
              >
                <Globe className="h-4 w-4" />
                <span>{isWebsiteMode ? 'Interactive Web Active' : 'Switch to Live Web'}</span>
              </Button>
            )}
            {onRepeatAnalysis && (
              <Button
                variant="outline"
                onClick={onRepeatAnalysis}
                disabled={isAnalyzing}
                className="h-11 gap-2"
              >
                <RotateCw className={cn('h-4 w-4', isAnalyzing && 'animate-spin')} />
                <span>Re-run</span>
              </Button>
            )}
          </div>
        )}

        {/* View Mode */}
        <div className="space-y-2.5">
          <Label className="text-xs font-medium text-muted-foreground">Visualization Mode</Label>
          <div className="grid grid-cols-2 gap-2">
            {VIEW_MODES.map((mode) => {
              const Icon = mode.icon;
              const active =
                mode.id === 'heatmap'
                  ? visualMode === 'heatmap' && activeLayer === 'none'
                  : visualMode === mode.id;
              return (
                <Button
                  key={mode.id}
                  type="button"
                  variant={active ? 'default' : 'outline'}
                  onClick={() => {
                    onChangeVisualMode(mode.id);
                    if (mode.id === 'heatmap' && onChangeActiveLayer) {
                      onChangeActiveLayer('none');
                    }
                  }}
                  className="h-11 justify-start gap-2.5 px-3.5"
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="text-xs font-medium">{mode.label}</span>
                </Button>
              );
            })}
          </div>
        </div>

        {/* Signal Layer Inspector */}
        {onChangeActiveLayer && (
          <div className="space-y-2.5">
            <Label className="text-xs font-medium text-muted-foreground">Signal Layer Inspector</Label>
            <Select
              value={activeLayer}
              onValueChange={(val) => {
                const layer = val as LayerInspectorId;
                onChangeActiveLayer(layer);
                if (layer !== 'none') onChangeVisualMode('heatmap');
              }}
            >
              <SelectTrigger className="h-11 text-xs">
                <SelectValue placeholder="Select signal channel" />
              </SelectTrigger>
              <SelectContent>
                {LAYER_OPTIONS.map((opt) => (
                  <SelectItem key={opt.id} value={opt.id}>
                    <div className="flex flex-col">
                      <span className="font-medium">{opt.label}</span>
                      <span className="text-[11px] text-muted-foreground">{opt.desc}</span>
                    </div>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}

        <Separator />

        {/* Mode-specific Controls */}
        {visualMode === 'heatmap' && (
          <div className="space-y-5">
            <div className="space-y-2.5">
              <Label className="text-xs font-medium text-muted-foreground">Colormap Palette</Label>
              <div className="grid grid-cols-2 gap-2">
                {COLORMAPS.map((cm) => {
                  const active = colormapTheme === cm.id;
                  return (
                    <button
                      key={cm.id}
                      type="button"
                      onClick={() => onChangeColormapTheme(cm.id)}
                      className={cn(
                        'flex flex-col gap-1.5 rounded-lg border p-2.5 text-left transition-colors min-h-[48px]',
                        active
                          ? 'border-primary bg-primary/10 text-foreground'
                          : 'border-border bg-background text-muted-foreground hover:bg-accent'
                      )}
                    >
                      <span className="text-xs font-medium">{cm.label}</span>
                      <div
                        className="h-2 w-full rounded-full"
                        style={{ background: cm.swatch }}
                      />
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <Label className="text-muted-foreground">Heatmap Opacity</Label>
                <span className="font-mono tabular-nums font-medium text-foreground">
                  {Math.round(heatmapOpacity * 100)}%
                </span>
              </div>
              <Slider
                min={0.1}
                max={1.0}
                step={0.05}
                value={[heatmapOpacity]}
                onValueChange={([v]) => onChangeHeatmapOpacity(v)}
              />
            </div>
          </div>
        )}

        {visualMode === 'fog_of_war' && (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <Label className="text-muted-foreground">Visibility Threshold</Label>
              <span className="font-mono tabular-nums font-medium text-foreground">
                {Math.round(fogThreshold * 100)}%
              </span>
            </div>
            <Slider
              min={0.05}
              max={0.8}
              step={0.05}
              value={[fogThreshold]}
              onValueChange={([v]) => onChangeFogThreshold(v)}
            />
          </div>
        )}

        {visualMode === 'split_ab' && (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <Label className="text-muted-foreground">Split Wipe Position</Label>
              <span className="font-mono tabular-nums font-medium text-foreground">
                {Math.round(splitPosition * 100)}%
              </span>
            </div>
            <Slider
              min={0}
              max={1}
              step={0.01}
              value={[splitPosition]}
              onValueChange={([v]) => onChangeSplitPosition(v)}
            />
          </div>
        )}

        <Separator />

        {/* Canvas Overlays */}
        <div className="space-y-3">
          <Label className="text-xs font-medium text-muted-foreground">Canvas Overlays</Label>

          {onToggleScanpathOverlay && (
            <div className="flex items-center justify-between min-h-[44px]">
              <div className="space-y-0.5">
                <Label htmlFor="mobile-scanpath-switch" className="text-sm font-medium text-foreground">
                  Gaze Scanpath
                </Label>
                <p className="text-xs text-muted-foreground">Predicted fixation sequence & saccades</p>
              </div>
              <Switch
                id="mobile-scanpath-switch"
                checked={showScanpathOverlay}
                onCheckedChange={onToggleScanpathOverlay}
              />
            </div>
          )}

          {onToggleAoiOverlay && (
            <div className="flex items-center justify-between min-h-[44px]">
              <div className="space-y-0.5">
                <Label htmlFor="mobile-aoi-switch" className="text-sm font-medium text-foreground">
                  AOI Bounding Boxes
                </Label>
                <p className="text-xs text-muted-foreground">Highlight measured target regions</p>
              </div>
              <Switch
                id="mobile-aoi-switch"
                checked={showAoiOverlay}
                onCheckedChange={onToggleAoiOverlay}
              />
            </div>
          )}

          {visualMode === 'heatmap' && onChangeShowContours && (
            <div className="flex items-center justify-between min-h-[44px]">
              <div className="space-y-0.5">
                <Label htmlFor="mobile-contours-switch" className="text-sm font-medium text-foreground">
                  Isotherm Contours
                </Label>
                <p className="text-xs text-muted-foreground">Percentile iso-density rings</p>
              </div>
              <Switch
                id="mobile-contours-switch"
                checked={showContours}
                onCheckedChange={onChangeShowContours}
              />
            </div>
          )}
        </div>

        {/* Gaze Timeline Scrubber */}
        {showScanpathOverlay && (
          <>
            <Separator />
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-medium text-muted-foreground">Gaze Timeline Playback</Label>
                <span className="font-mono text-xs font-semibold text-primary tabular-nums">
                  {clampedTime.toFixed(1)}s / {maxDurationSec.toFixed(0)}s
                </span>
              </div>
              <div className="flex items-center gap-3">
                <Button
                  type="button"
                  size="icon"
                  variant="secondary"
                  className="h-11 w-11 shrink-0"
                  onClick={() => {
                    if (scrubberTimeSec >= maxDurationSec) onChangeScrubberTimeSec(0);
                    setIsPlayingGaze(!isPlayingGaze);
                  }}
                >
                  {isPlayingGaze ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                </Button>
                <Button
                  type="button"
                  size="icon"
                  variant="outline"
                  className="h-11 w-11 shrink-0"
                  onClick={() => {
                    setIsPlayingGaze(false);
                    onChangeScrubberTimeSec(0);
                  }}
                >
                  <RotateCcw className="h-4 w-4" />
                </Button>
                <Slider
                  min={0}
                  max={maxDurationSec}
                  step={0.1}
                  value={[clampedTime]}
                  onValueChange={([v]) => {
                    setIsPlayingGaze(false);
                    onChangeScrubberTimeSec(v);
                  }}
                  className="flex-1"
                />
              </div>
            </div>
          </>
        )}
      </div>
    );
  }

  // Desktop Horizontal Controls Bar
  return (
    <div className="hidden lg:flex h-12 bg-card border-b border-border px-4 items-center justify-between gap-4 select-none z-20 shrink-0 overflow-x-auto no-scrollbar">
      {/* Left: View Modes & Signal Inspector */}
      <div className="flex items-center gap-2.5 shrink-0">
        {isWebsiteProject && onToggleWebsiteMode && (
          <Button
            size="sm"
            variant={isWebsiteMode ? 'default' : 'outline'}
            onClick={() => onToggleWebsiteMode(!isWebsiteMode)}
            className="h-8 gap-1.5 text-xs whitespace-nowrap"
          >
            <Globe className="h-3.5 w-3.5" />
            <span>{isWebsiteMode ? 'Live Web' : 'Open Live Web'}</span>
          </Button>
        )}

        {/* Segmented View Modes */}
        <div className="inline-flex items-center rounded-lg bg-muted p-0.5 border border-border/60">
          {VIEW_MODES.map((mode) => {
            const Icon = mode.icon;
            const active =
              mode.id === 'heatmap'
                ? visualMode === 'heatmap' && activeLayer === 'none'
                : visualMode === mode.id;
            return (
              <button
                key={mode.id}
                type="button"
                onClick={() => {
                  onChangeVisualMode(mode.id);
                  if (mode.id === 'heatmap' && onChangeActiveLayer) {
                    onChangeActiveLayer('none');
                  }
                }}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  active
                    ? 'bg-background text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                <Icon className={cn('h-3.5 w-3.5', active && 'text-primary')} />
                <span>{mode.label}</span>
              </button>
            );
          })}
        </div>

        {/* Signal Layer Inspector */}
        {onChangeActiveLayer && (
          <Select
            value={activeLayer}
            onValueChange={(val) => {
              const layer = val as LayerInspectorId;
              onChangeActiveLayer(layer);
              if (layer !== 'none') onChangeVisualMode('heatmap');
            }}
          >
            <SelectTrigger className="h-8 w-[176px] text-xs bg-background">
              <SelectValue placeholder="Signal layer" />
            </SelectTrigger>
            <SelectContent>
              {LAYER_OPTIONS.map((opt) => (
                <SelectItem key={opt.id} value={opt.id}>
                  {opt.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}

        <Separator orientation="vertical" className="h-5" />

        {/* Overlay Toggle Buttons */}
        <div className="flex items-center gap-1">
          {onToggleScanpathOverlay && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  size="sm"
                  variant={showScanpathOverlay ? 'secondary' : 'ghost'}
                  onClick={() => onToggleScanpathOverlay(!showScanpathOverlay)}
                  className={cn(
                    'h-8 gap-1.5 px-2.5 text-xs whitespace-nowrap',
                    showScanpathOverlay && 'text-primary border border-primary/30'
                  )}
                >
                  <Footprints className="h-3.5 w-3.5" />
                  <span>Scanpath</span>
                </Button>
              </TooltipTrigger>
              <TooltipContent>Toggle predicted gaze scanpath overlay</TooltipContent>
            </Tooltip>
          )}

          {onToggleAoiOverlay && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  size="sm"
                  variant={showAoiOverlay ? 'secondary' : 'ghost'}
                  onClick={() => onToggleAoiOverlay(!showAoiOverlay)}
                  className={cn(
                    'h-8 gap-1.5 px-2.5 text-xs whitespace-nowrap',
                    showAoiOverlay && 'text-primary border border-primary/30'
                  )}
                >
                  <Layers className="h-3.5 w-3.5" />
                  <span>AOIs</span>
                </Button>
              </TooltipTrigger>
              <TooltipContent>Toggle Area of Interest bounding boxes</TooltipContent>
            </Tooltip>
          )}
        </div>
      </div>

      {/* Right: Sliders, Palette & Timeline */}
      <div className="flex items-center gap-3.5 shrink-0">
        {showScanpathOverlay && (
          <div className="flex items-center gap-2 rounded-md border border-border bg-background px-2 py-1">
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-6 w-6 text-primary"
                  onClick={() => {
                    if (scrubberTimeSec >= maxDurationSec) onChangeScrubberTimeSec(0);
                    setIsPlayingGaze(!isPlayingGaze);
                  }}
                >
                  {isPlayingGaze ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                </Button>
              </TooltipTrigger>
              <TooltipContent>{isPlayingGaze ? 'Pause gaze timeline' : 'Play gaze timeline'}</TooltipContent>
            </Tooltip>

            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-6 w-6 text-muted-foreground hover:text-foreground"
                  onClick={() => {
                    setIsPlayingGaze(false);
                    onChangeScrubberTimeSec(0);
                  }}
                >
                  <RotateCcw className="h-3 w-3" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Reset timeline to 0.0s</TooltipContent>
            </Tooltip>

            <Slider
              min={0}
              max={maxDurationSec}
              step={0.1}
              value={[clampedTime]}
              onValueChange={([v]) => {
                setIsPlayingGaze(false);
                onChangeScrubberTimeSec(v);
              }}
              className="w-20"
            />
            <span className="font-mono text-[11px] font-medium text-foreground tabular-nums w-9 text-right">
              {clampedTime.toFixed(1)}s
            </span>
          </div>
        )}

        {visualMode === 'heatmap' && (
          <div className="flex items-center gap-3">
            <Select value={colormapTheme} onValueChange={(v) => onChangeColormapTheme(v as ColormapTheme)}>
              <SelectTrigger className="h-8 w-[108px] text-xs bg-background">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {COLORMAPS.map((cm) => (
                  <SelectItem key={cm.id} value={cm.id}>
                    <span className="flex items-center gap-2">
                      <span
                        className="h-2.5 w-4 rounded-sm shrink-0"
                        style={{ background: cm.swatch }}
                      />
                      <span>{cm.label}</span>
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {onChangeShowContours && (
              <div className="flex items-center gap-2">
                <Switch
                  id="desktop-contours-switch"
                  checked={showContours}
                  onCheckedChange={onChangeShowContours}
                />
                <Label
                  htmlFor="desktop-contours-switch"
                  className="text-xs text-muted-foreground cursor-pointer whitespace-nowrap"
                >
                  Contours
                </Label>
              </div>
            )}

            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground">Opacity</span>
              <Slider
                min={0.1}
                max={1.0}
                step={0.05}
                value={[heatmapOpacity]}
                onValueChange={([v]) => onChangeHeatmapOpacity(v)}
                className="w-20"
              />
              <span className="font-mono text-[11px] text-foreground tabular-nums w-8 text-right">
                {Math.round(heatmapOpacity * 100)}%
              </span>
            </div>
          </div>
        )}

        {visualMode === 'fog_of_war' && (
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground whitespace-nowrap">Visibility</span>
            <Slider
              min={0.05}
              max={0.8}
              step={0.05}
              value={[fogThreshold]}
              onValueChange={([v]) => onChangeFogThreshold(v)}
              className="w-24"
            />
            <span className="font-mono text-[11px] text-foreground tabular-nums w-8 text-right">
              {Math.round(fogThreshold * 100)}%
            </span>
          </div>
        )}

        {visualMode === 'split_ab' && (
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground whitespace-nowrap">Split</span>
            <Slider
              min={0}
              max={1}
              step={0.01}
              value={[splitPosition]}
              onValueChange={([v]) => onChangeSplitPosition(v)}
              className="w-24"
            />
            <span className="font-mono text-[11px] text-foreground tabular-nums w-8 text-right">
              {Math.round(splitPosition * 100)}%
            </span>
          </div>
        )}

        {onRepeatAnalysis && isWebsiteProject && (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="h-8 w-8"
                onClick={onRepeatAnalysis}
                disabled={isAnalyzing}
              >
                <RotateCw className={cn('h-3.5 w-3.5', isAnalyzing && 'animate-spin')} />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Re-analyze current webpage</TooltipContent>
          </Tooltip>
        )}
      </div>
    </div>
  );
};
