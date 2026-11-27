import React, { useState } from 'react';
import {
  DomainPreset,
  ViewportMode,
  ModelTier,
  ScriptDirection,
  ViewingDuration,
} from '@/types/studio';
import { PROCEDURAL_STUDIO_SAMPLES } from '@/data/procedural-samples';
import { StudioProject } from '@/services/project-storage';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import {
  Globe,
  Upload,
  Download,
  Monitor,
  Tablet,
  Smartphone,
  ChevronDown,
  Loader2,
  FolderOpen,
  Plus,
  Trash2,
  Edit2,
  Check,
  BookOpen,
  Brain,
  Zap,
  Rocket,
  Gem,
  Calculator,
  Cpu,
  Archive,
  Sun,
  Moon,
  LayoutGrid,
  FolderKanban,
  Sliders,
  GitCompare,
} from 'lucide-react';
import { cn } from '@/lib/utils';

export interface StudioHeaderProps {
  domainPreset: DomainPreset;
  onChangeDomainPreset: (preset: DomainPreset) => void;
  modelTier: ModelTier;
  onChangeModelTier: (tier: ModelTier) => void;
  scriptDirection: ScriptDirection;
  onChangeScriptDirection: (dir: ScriptDirection) => void;
  viewingDuration: ViewingDuration;
  onChangeViewingDuration: (dur: ViewingDuration) => void;
  onSelectProceduralSample: (sampleId: string) => void;
  onCaptureUrl: (url: string, viewport: ViewportMode) => void;
  isCapturingUrl: boolean;
  onOpenUpload: () => void;
  onOpenExport: () => void;
  onOpenSpecs?: () => void;
  isAnalyzing: boolean;
  activeAssetTitle: string;
  projects: StudioProject[];
  activeProjectId: string | null;
  onSelectProject: (id: string) => void;
  onCreateProject: () => void;
  onDeleteProject: (id: string) => void;
  onRenameProject: (id: string, name: string) => void;
  lastSavedTime: number | null;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  activeView: 'projects' | 'studio' | 'compare';
  onChangeView: (view: 'projects' | 'studio' | 'compare') => void;
  onOpenMobileSettings?: () => void;
}

export const MODEL_META: Record<
  ModelTier,
  {
    label: string;
    labelShort: string;
    metric: string;
    icon: typeof Brain;
    description: string;
    mathWeight: string;
    bundleUrl?: string;
    isMathOnly?: boolean;
  }
> = {
  low: {
    label: 'Low · Pure Math',
    labelShort: 'Low',
    metric: '0 MB VRAM · Deterministic',
    icon: Calculator,
    description: 'Closed-form 11-channel vision science pipeline with zero neural weights (w_L = 0).',
    mathWeight: 'w_L = 0',
    isMathOnly: true,
  },
  fast: {
    label: 'Fast · MobileNetV3',
    labelShort: 'Fast',
    metric: '84.2% AUC · 1 Pass',
    icon: Zap,
    description: 'Distilled student model (~15 ms latency) optimized for mobile and real-time scrubbing.',
    mathWeight: 'w_L = 0.28',
    bundleUrl: '/models/attentix_fast.attentix',
  },
  medium: {
    label: 'Medium · Standard ONNX',
    labelShort: 'Medium',
    metric: '90.8% AUC · Edge-Guided',
    icon: Cpu,
    description: 'Balanced convolutional extractor with Sobel edge-guided spatial alignment.',
    mathWeight: 'w_L = 0.35',
    bundleUrl: '/models/attentix_medium.attentix',
  },
  high: {
    label: 'High · Hybrid Standard',
    labelShort: 'High',
    metric: '95.2% AUC · 2 Passes',
    icon: Brain,
    description: 'Reference ASPP model with 2-pass foveal refinement on primary hotspots.',
    mathWeight: 'w_L = 0.42',
    bundleUrl: '/models/attentix_high.attentix',
  },
  max: {
    label: 'Max · Deep Ensemble',
    labelShort: 'Max',
    metric: '96.5% AUC · 3 Passes',
    icon: Rocket,
    description: 'Progressive 3-pass multi-scale pyramid fusing global scene and zoomed UI targets.',
    mathWeight: 'w_L = 0.50',
    bundleUrl: '/models/attentix_max.attentix',
  },
  ultra: {
    label: 'Ultra · Peak Ensemble',
    labelShort: 'Ultra',
    metric: '97.8% AUC · 5 Quadrants',
    icon: Gem,
    description: '5 parallel neural passes across full frame and 4 overlapping foveal quadrants.',
    mathWeight: 'w_L = 0.58',
    bundleUrl: '/models/attentix_ultra.attentix',
  },
  hybrid: {
    label: 'High · Hybrid Standard',
    labelShort: 'High',
    metric: '95.2% AUC · 2 Passes',
    icon: Brain,
    description: 'Reference ASPP neural feature bank fused with vision science.',
    mathWeight: 'w_L = 0.42',
    bundleUrl: '/models/attentix_high.attentix',
  },
  fast_browser: {
    label: 'Fast · MobileNetV3',
    labelShort: 'Fast',
    metric: '84.2% AUC · 1 Pass',
    icon: Zap,
    description: 'Distilled MobileNetV3 model for low-latency live previews.',
    mathWeight: 'w_L = 0.28',
    bundleUrl: '/models/attentix_fast.attentix',
  },
  hand_crafted: {
    label: 'Low · Pure Math',
    labelShort: 'Low',
    metric: '0 MB VRAM · Deterministic',
    icon: Calculator,
    description: 'Pure vision-science baseline with zero neural weights.',
    mathWeight: 'w_L = 0',
    isMathOnly: true,
  },
  deep_ensemble: {
    label: 'Max · Deep Ensemble',
    labelShort: 'Max',
    metric: '96.5% AUC · 3 Passes',
    icon: Rocket,
    description: 'Multi-scale neural feature extractor with semantic hierarchy emphasis.',
    mathWeight: 'w_L = 0.50',
    bundleUrl: '/models/attentix_max.attentix',
  },
};

const PRIMARY_MODEL_TIERS: ModelTier[] = ['low', 'fast', 'medium', 'high', 'max', 'ultra'];

const DOMAIN_PRESETS: { id: DomainPreset; label: string }[] = [
  { id: 'ui_ux', label: 'UI / UX' },
  { id: 'advertising', label: 'Ad / Brand' },
  { id: 'editorial_book', label: 'Editorial' },
  { id: 'fine_art', label: 'Fine Art' },
];

const VIEWING_DURATIONS: { id: ViewingDuration; label: string; subtitle: string }[] = [
  { id: '1s', label: '1s', subtitle: 'First glance' },
  { id: '3s', label: '3s', subtitle: 'Hero focus' },
  { id: '5s', label: '5s', subtitle: 'Layout scan' },
  { id: '7s', label: '7s', subtitle: 'Text reading' },
  { id: '15s', label: '15s', subtitle: 'Detailed flow' },
  { id: '30s', label: '30s', subtitle: 'Immersion' },
  { id: '60s', label: '60s', subtitle: 'Full exploration' },
];

const isTierSelected = (active: ModelTier, tierKey: ModelTier) =>
  active === tierKey ||
  (tierKey === 'high' && active === 'hybrid') ||
  (tierKey === 'fast' && active === 'fast_browser') ||
  (tierKey === 'low' && active === 'hand_crafted') ||
  (tierKey === 'max' && active === 'deep_ensemble');

export const StudioHeader: React.FC<StudioHeaderProps> = ({
  domainPreset,
  onChangeDomainPreset,
  modelTier,
  onChangeModelTier,
  scriptDirection,
  onChangeScriptDirection,
  viewingDuration,
  onChangeViewingDuration,
  onSelectProceduralSample,
  onCaptureUrl,
  isCapturingUrl,
  onOpenUpload,
  onOpenExport,
  onOpenSpecs,
  isAnalyzing,
  activeAssetTitle,
  projects,
  activeProjectId,
  onSelectProject,
  onCreateProject,
  onDeleteProject,
  onRenameProject,
  lastSavedTime,
  theme,
  onToggleTheme,
  activeView,
  onChangeView,
  onOpenMobileSettings,
}) => {
  const [urlInput, setUrlInput] = useState('');
  const [viewport, setViewport] = useState<ViewportMode>('desktop');
  const [projectOpen, setProjectOpen] = useState(false);
  const [urlOpen, setUrlOpen] = useState(false);
  const [modelOpen, setModelOpen] = useState(false);
  const [editingProjectId, setEditingProjectId] = useState<string | null>(null);
  const [editNameValue, setEditNameValue] = useState('');

  const currentModelMeta = MODEL_META[modelTier] || MODEL_META.high;
  const CurrentModelIcon = currentModelMeta.icon || Brain;

  const handleUrlSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (urlInput.trim()) {
      onCaptureUrl(urlInput.trim(), viewport);
      setUrlInput('');
      setUrlOpen(false);
    }
  };

  const handleStartRename = (e: React.MouseEvent, proj: StudioProject) => {
    e.stopPropagation();
    setEditingProjectId(proj.id);
    setEditNameValue(proj.name);
  };

  const handleSaveRename = (e: React.FormEvent, projId: string) => {
    e.preventDefault();
    if (editNameValue.trim()) {
      onRenameProject(projId, editNameValue.trim());
    }
    setEditingProjectId(null);
  };

  const durationBadge = viewingDuration === '60s' || viewingDuration === '1m' ? '60s' : viewingDuration;

  return (
    <header className="h-[52px] lg:h-14 bg-card border-b border-border px-3 lg:px-4 flex items-center justify-between gap-3 select-none z-30 shrink-0">
      {/* Zone 1: Brand + Workspace View Switch + Project Switcher Breadcrumb */}
      <div className="flex items-center gap-2 min-w-0">
        <button
          type="button"
          onClick={() => onChangeView('studio')}
          className="text-base font-bold tracking-tight text-foreground whitespace-nowrap shrink-0 hover:opacity-85 transition-opacity"
        >
          attentix
        </button>

        {/* Desktop Projects / Studio / Compare Workspace Toggle */}
        <div className="hidden lg:inline-flex items-center rounded-md bg-muted p-0.5 border border-border/60 ml-1 shrink-0">
          <button
            type="button"
            onClick={() => onChangeView('projects')}
            className={cn(
              'inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors',
              activeView === 'projects'
                ? 'bg-background text-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground'
            )}
          >
            <FolderKanban className="h-3.5 w-3.5" />
            <span>Projects</span>
            <span className="font-mono text-[10px] opacity-70 tabular-nums">{projects.length}</span>
          </button>
          <button
            type="button"
            onClick={() => onChangeView('studio')}
            className={cn(
              'rounded px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors',
              activeView === 'studio'
                ? 'bg-background text-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground'
            )}
          >
            Studio
          </button>
          <button
            type="button"
            onClick={() => onChangeView('compare')}
            className={cn(
              'inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors',
              activeView === 'compare'
                ? 'bg-background text-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground'
            )}
          >
            <GitCompare className="h-3.5 w-3.5" />
            <span>Compare</span>
          </button>
        </div>

        <span className="lg:hidden text-muted-foreground/40 text-sm select-none shrink-0" aria-hidden="true">
          /
        </span>

        {/* Project Switcher Popover (shown when in Studio or on mobile) */}
        <Popover open={projectOpen} onOpenChange={setProjectOpen}>
          <PopoverTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-9 lg:h-8 px-2 gap-1.5 max-w-[165px] sm:max-w-[230px] text-foreground hover:bg-accent"
            >
              <FolderOpen className="h-3.5 w-3.5 text-primary shrink-0" />
              <span className="truncate text-xs font-medium">{activeAssetTitle}</span>
              {isAnalyzing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-primary shrink-0" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5 opacity-60 shrink-0" />
              )}
            </Button>
          </PopoverTrigger>

          <PopoverContent align="start" className="w-80 max-w-[calc(100vw-1.5rem)] p-2">
            <div className="flex items-center justify-between px-2 py-1.5">
              <span className="text-xs font-medium text-muted-foreground tabular-nums">
                Projects ({projects.length})
              </span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-xs text-primary hover:text-primary gap-1"
                onClick={() => {
                  setProjectOpen(false);
                  onCreateProject();
                }}
              >
                <Plus className="h-3.5 w-3.5" />
                <span>New</span>
              </Button>
            </div>

            <Separator className="my-1" />

            <div className="max-h-64 overflow-y-auto space-y-0.5 py-1">
              {projects.map((proj) => {
                const isActive = proj.id === activeProjectId;
                const isEditing = editingProjectId === proj.id;

                return (
                  <div
                    key={proj.id}
                    onClick={() => {
                      if (!isEditing) {
                        onSelectProject(proj.id);
                        setProjectOpen(false);
                      }
                    }}
                    className={cn(
                      'group flex items-center justify-between gap-2 rounded-md px-2.5 py-2 text-xs cursor-pointer transition-colors min-h-[42px]',
                      isActive
                        ? 'bg-primary/10 text-foreground font-medium'
                        : 'text-foreground/80 hover:bg-accent'
                    )}
                  >
                    {isEditing ? (
                      <form
                        onSubmit={(e) => handleSaveRename(e, proj.id)}
                        onClick={(e) => e.stopPropagation()}
                        className="flex items-center gap-1.5 flex-1"
                      >
                        <Input
                          value={editNameValue}
                          onChange={(e) => setEditNameValue(e.target.value)}
                          className="h-7 text-xs"
                          autoFocus
                        />
                        <Button type="submit" size="icon" className="h-7 w-7 shrink-0">
                          <Check className="h-3.5 w-3.5" />
                        </Button>
                      </form>
                    ) : (
                      <>
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-xs font-medium">{proj.name}</div>
                          <div className="text-[11px] text-muted-foreground tabular-nums">
                            {proj.domainPreset.replace('_', ' ')} · {proj.aois.length} AOIs
                          </div>
                        </div>
                        <div className="flex items-center gap-0.5 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity shrink-0">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7 text-muted-foreground hover:text-foreground"
                            onClick={(e) => handleStartRename(e, proj)}
                            title="Rename project"
                          >
                            <Edit2 className="h-3 w-3" />
                          </Button>
                          {projects.length > 1 && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 text-muted-foreground hover:text-destructive"
                              onClick={(e) => {
                                e.stopPropagation();
                                onDeleteProject(proj.id);
                              }}
                              title="Delete project"
                            >
                              <Trash2 className="h-3 w-3" />
                            </Button>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
            </div>

            <Separator className="my-1" />
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="w-full h-8 justify-between px-2 text-xs text-primary hover:text-primary"
              onClick={() => {
                setProjectOpen(false);
                onChangeView('projects');
              }}
            >
              <span>Manage All Projects</span>
              <FolderKanban className="h-3.5 w-3.5" />
            </Button>

            {lastSavedTime && (
              <>
                <Separator className="my-1" />
                <div className="flex items-center justify-between px-2 py-1 text-[11px] text-muted-foreground tabular-nums">
                  <span>Saved locally</span>
                  <span className="font-mono">
                    {new Date(lastSavedTime).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
              </>
            )}
          </PopoverContent>
        </Popover>
      </div>

      {/* Zone 2: Desktop Domain Preset + URL Capture + Benchmarks (Studio view only) */}
      {activeView === 'studio' && (
      <div className="hidden xl:flex items-center gap-2 shrink-0">
        <div className="inline-flex items-center rounded-lg bg-muted p-0.5 border border-border/60">
          {DOMAIN_PRESETS.map((dp) => {
            const active = domainPreset === dp.id;
            return (
              <button
                key={dp.id}
                type="button"
                onClick={() => onChangeDomainPreset(dp.id)}
                className={cn(
                  'rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  active
                    ? 'bg-background text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                {dp.label}
              </button>
            );
          })}
        </div>

        {/* Analyze Website URL Popover */}
        <Popover open={urlOpen} onOpenChange={setUrlOpen}>
          <PopoverTrigger asChild>
            <Button type="button" variant="outline" size="sm" className="h-8 gap-1.5 text-xs whitespace-nowrap">
              <Globe className="h-3.5 w-3.5 text-primary" />
              <span>Analyze URL</span>
            </Button>
          </PopoverTrigger>
          <PopoverContent align="center" className="w-96 p-4">
            <form onSubmit={handleUrlSubmit} className="space-y-3">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-medium">Capture live webpage</Label>
                <div className="inline-flex items-center rounded-md bg-muted p-0.5 border border-border/60">
                  {(
                    [
                      { id: 'desktop', icon: Monitor, title: 'Desktop (1440px)' },
                      { id: 'tablet', icon: Tablet, title: 'Tablet (768px)' },
                      { id: 'mobile', icon: Smartphone, title: 'Mobile (390px)' },
                    ] as const
                  ).map((v) => {
                    const Icon = v.icon;
                    return (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => setViewport(v.id)}
                        title={v.title}
                        className={cn(
                          'p-1.5 rounded transition-colors',
                          viewport === v.id
                            ? 'bg-background text-foreground shadow-sm'
                            : 'text-muted-foreground hover:text-foreground'
                        )}
                      >
                        <Icon className="h-3.5 w-3.5" />
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <Input
                  type="text"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  placeholder="https://example.com"
                  className="h-9 font-mono text-xs"
                  autoFocus
                />
                <Button
                  type="submit"
                  size="sm"
                  disabled={isCapturingUrl || !urlInput.trim()}
                  className="h-9 px-3.5 shrink-0"
                >
                  {isCapturingUrl ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Capture'}
                </Button>
              </div>
            </form>
          </PopoverContent>
        </Popover>

        {/* Procedural Benchmarks Dropdown */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button type="button" variant="outline" size="sm" className="h-8 gap-1.5 text-xs whitespace-nowrap">
              <LayoutGrid className="h-3.5 w-3.5 text-muted-foreground" />
              <span>Benchmarks</span>
              <ChevronDown className="h-3.5 w-3.5 opacity-60" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="center" className="w-64">
            <DropdownMenuLabel>Procedural Test Suite</DropdownMenuLabel>
            <DropdownMenuSeparator />
            {PROCEDURAL_STUDIO_SAMPLES.map((sample) => (
              <DropdownMenuItem
                key={sample.id}
                onSelect={() => onSelectProceduralSample(sample.id)}
                className="flex-col items-start gap-0.5 py-2"
              >
                <span className="font-medium text-foreground">{sample.name}</span>
                <span className="text-[11px] text-muted-foreground tabular-nums">
                  {sample.category} · {sample.width}×{sample.height}
                </span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      )}

      {/* Zone 3: Model Config, Specs, Theme, Upload, Export */}
      <div className="flex items-center gap-1.5 shrink-0">
        {/* Model Architecture & Priors Popover (Desktop Studio view) */}
        {activeView === 'studio' && (
        <Popover open={modelOpen} onOpenChange={setModelOpen}>
          <PopoverTrigger asChild>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="hidden md:inline-flex h-8 gap-1.5 text-xs whitespace-nowrap"
            >
              <CurrentModelIcon className="h-3.5 w-3.5 text-primary shrink-0" />
              <span className="font-medium">{currentModelMeta.labelShort}</span>
              <span className="text-muted-foreground font-mono text-[11px] tabular-nums">
                · {scriptDirection.toUpperCase()} · {durationBadge}
              </span>
              <ChevronDown className="h-3.5 w-3.5 opacity-60 shrink-0" />
            </Button>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-[440px] max-w-[calc(100vw-1.5rem)] p-4">
            <ModelConfigPanel
              modelTier={modelTier}
              onChangeModelTier={onChangeModelTier}
              scriptDirection={scriptDirection}
              onChangeScriptDirection={onChangeScriptDirection}
              viewingDuration={viewingDuration}
              onChangeViewingDuration={onChangeViewingDuration}
            />
          </PopoverContent>
        </Popover>
        )}

        {onOpenSpecs && (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={onOpenSpecs}
                className="hidden lg:inline-flex h-8 w-8 text-muted-foreground hover:text-foreground"
              >
                <BookOpen className="h-4 w-4" />
                <span className="sr-only">Mathematical Model Specification</span>
              </Button>
            </TooltipTrigger>
            <TooltipContent>Algorithm Specification</TooltipContent>
          </Tooltip>
        )}

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={onToggleTheme}
              className="hidden sm:inline-flex h-8 w-8 text-muted-foreground hover:text-foreground"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              <span className="sr-only">Toggle color theme</span>
            </Button>
          </TooltipTrigger>
          <TooltipContent>{theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}</TooltipContent>
        </Tooltip>

        {onOpenMobileSettings && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={onOpenMobileSettings}
            className="lg:hidden h-9 w-9 text-muted-foreground hover:text-foreground"
            title="Model & Studio settings"
          >
            <Sliders className="h-4 w-4" />
            <span className="sr-only">Model and Studio Settings</span>
          </Button>
        )}

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onOpenUpload}
          className="h-9 lg:h-8 gap-1.5 px-2.5 lg:px-3 text-xs whitespace-nowrap"
        >
          <Upload className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">New Asset</span>
        </Button>

        {activeView === 'studio' && (
          <Button
            type="button"
            size="sm"
            onClick={onOpenExport}
            className="h-9 lg:h-8 gap-1.5 px-3 text-xs font-semibold whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export</span>
          </Button>
        )}
      </div>
    </header>
  );
};

/* Reusable Model Architecture + Priors Panel (used in both Desktop Popover and Mobile Studio Sheet) */
interface ModelConfigPanelProps {
  modelTier: ModelTier;
  onChangeModelTier: (tier: ModelTier) => void;
  scriptDirection: ScriptDirection;
  onChangeScriptDirection: (dir: ScriptDirection) => void;
  viewingDuration: ViewingDuration;
  onChangeViewingDuration: (dur: ViewingDuration) => void;
}

export const ModelConfigPanel: React.FC<ModelConfigPanelProps> = ({
  modelTier,
  onChangeModelTier,
  scriptDirection,
  onChangeScriptDirection,
  viewingDuration,
  onChangeViewingDuration,
}) => {
  return (
    <Tabs defaultValue="tier" className="w-full">
      <div className="flex items-center justify-between mb-3">
        <span className="text-xs font-semibold text-foreground">Model & Priors</span>
        <TabsList className="h-8">
          <TabsTrigger value="tier" className="text-[11px] px-2.5">
            Quality Tier
          </TabsTrigger>
          <TabsTrigger value="priors" className="text-[11px] px-2.5">
            Priors & Time
          </TabsTrigger>
        </TabsList>
      </div>

      <TabsContent value="tier" className="mt-0 space-y-1.5 max-h-[55vh] overflow-y-auto pr-0.5">
        {PRIMARY_MODEL_TIERS.map((tierKey) => {
          const meta = MODEL_META[tierKey];
          const Icon = meta.icon;
          const selected = isTierSelected(modelTier, tierKey);

          return (
            <div
              key={tierKey}
              role="button"
              tabIndex={0}
              onClick={() => onChangeModelTier(tierKey)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onChangeModelTier(tierKey);
                }
              }}
              className={cn(
                'rounded-lg border p-2.5 text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                selected
                  ? 'border-primary bg-primary/10'
                  : 'border-border bg-background hover:bg-accent/50'
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Icon className={cn('h-3.5 w-3.5 shrink-0', selected ? 'text-primary' : 'text-muted-foreground')} />
                  <span className="text-xs font-semibold text-foreground truncate">{meta.label}</span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="text-[11px] font-mono text-muted-foreground tabular-nums">{meta.metric}</span>
                  {selected && <Check className="h-3.5 w-3.5 text-primary" />}
                </div>
              </div>
              <p className="mt-1 text-[11px] text-muted-foreground leading-relaxed">{meta.description}</p>
              <div className="mt-2 pt-1.5 border-t border-border/60 flex items-center justify-between text-[11px] font-mono text-muted-foreground">
                <span>{meta.mathWeight}</span>
                {meta.bundleUrl ? (
                  <a
                    href={meta.bundleUrl}
                    download
                    onClick={(e) => e.stopPropagation()}
                    className="inline-flex items-center gap-1 text-primary hover:underline font-sans font-medium"
                  >
                    <Archive className="h-3 w-3" />
                    <span>Bundle</span>
                  </a>
                ) : (
                  <span className="font-sans">Closed-form math</span>
                )}
              </div>
            </div>
          );
        })}
      </TabsContent>

      <TabsContent value="priors" className="mt-0 space-y-4">
        <div className="space-y-2">
          <Label className="text-xs text-muted-foreground">Script Reading Direction</Label>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                { id: 'ltr', label: 'Left-to-Right (LTR)', sub: 'Latin / Western flow' },
                { id: 'rtl', label: 'Right-to-Left (RTL)', sub: 'Arabic / Hebrew flow' },
              ] as const
            ).map((dir) => {
              const active = scriptDirection === dir.id;
              return (
                <button
                  key={dir.id}
                  type="button"
                  onClick={() => onChangeScriptDirection(dir.id)}
                  className={cn(
                    'rounded-lg border p-2.5 text-left transition-colors min-h-[52px]',
                    active
                      ? 'border-primary bg-primary/10 text-foreground'
                      : 'border-border bg-background text-muted-foreground hover:bg-accent'
                  )}
                >
                  <div className="flex items-center justify-between text-xs font-semibold text-foreground">
                    <span>{dir.label}</span>
                    {active && <Check className="h-3.5 w-3.5 text-primary" />}
                  </div>
                  <div className="mt-0.5 text-[11px] text-muted-foreground">{dir.sub}</div>
                </button>
              );
            })}
          </div>
        </div>

        <Separator />

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label className="text-xs text-muted-foreground">Exposure Duration</Label>
            <span className="text-[11px] font-mono text-muted-foreground">1s to 60s</span>
          </div>
          <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5">
            {VIEWING_DURATIONS.map((dur) => {
              const active =
                viewingDuration === dur.id || (dur.id === '60s' && viewingDuration === '1m');
              return (
                <button
                  key={dur.id}
                  type="button"
                  onClick={() => onChangeViewingDuration(dur.id)}
                  className={cn(
                    'rounded-lg border p-2 text-center transition-colors min-h-[48px]',
                    active
                      ? 'border-primary bg-primary/10 text-foreground'
                      : 'border-border bg-background text-muted-foreground hover:bg-accent'
                  )}
                >
                  <div className="text-xs font-semibold font-mono tabular-nums text-foreground">
                    {dur.label}
                  </div>
                  <div className="text-[10px] text-muted-foreground truncate">{dur.subtitle}</div>
                </button>
              );
            })}
          </div>
        </div>
      </TabsContent>
    </Tabs>
  );
};

/* Mobile Studio Sheet Content (Domain, Model, URL, Benchmarks, Theme, Specs, Export) */
interface MobileStudioSheetContentProps {
  domainPreset: DomainPreset;
  onChangeDomainPreset: (preset: DomainPreset) => void;
  modelTier: ModelTier;
  onChangeModelTier: (tier: ModelTier) => void;
  scriptDirection: ScriptDirection;
  onChangeScriptDirection: (dir: ScriptDirection) => void;
  viewingDuration: ViewingDuration;
  onChangeViewingDuration: (dur: ViewingDuration) => void;
  onOpenUpload: () => void;
  onOpenExport: () => void;
  onOpenSpecs: () => void;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  onClose: () => void;
}

export const MobileStudioSheetContent: React.FC<MobileStudioSheetContentProps> = ({
  domainPreset,
  onChangeDomainPreset,
  modelTier,
  onChangeModelTier,
  scriptDirection,
  onChangeScriptDirection,
  viewingDuration,
  onChangeViewingDuration,
  onOpenUpload,
  onOpenExport,
  onOpenSpecs,
  theme,
  onToggleTheme,
  onClose,
}) => {
  return (
    <div className="space-y-6 pb-6">
      {/* Quick Studio Actions */}
      <div className="grid grid-cols-2 gap-2">
        <Button
          type="button"
          variant="outline"
          className="h-11 gap-2"
          onClick={() => {
            onClose();
            onOpenUpload();
          }}
        >
          <Upload className="h-4 w-4" />
          <span className="text-xs">Upload / URL</span>
        </Button>
        <Button
          type="button"
          className="h-11 gap-2"
          onClick={() => {
            onClose();
            onOpenExport();
          }}
        >
          <Download className="h-4 w-4" />
          <span className="text-xs">Export Report</span>
        </Button>
      </div>

      {/* Domain Prior */}
      <div className="space-y-2.5">
        <Label className="text-xs font-medium text-muted-foreground">Domain Visual Prior</Label>
        <div className="grid grid-cols-2 gap-2">
          {DOMAIN_PRESETS.map((dp) => {
            const active = domainPreset === dp.id;
            return (
              <Button
                key={dp.id}
                type="button"
                variant={active ? 'default' : 'outline'}
                onClick={() => onChangeDomainPreset(dp.id)}
                className="h-11 justify-between px-3.5 text-xs"
              >
                <span>{dp.label}</span>
                {active && <Check className="h-3.5 w-3.5" />}
              </Button>
            );
          })}
        </div>
      </div>

      <Separator />

      {/* Model Tier & Priors */}
      <ModelConfigPanel
        modelTier={modelTier}
        onChangeModelTier={onChangeModelTier}
        scriptDirection={scriptDirection}
        onChangeScriptDirection={onChangeScriptDirection}
        viewingDuration={viewingDuration}
        onChangeViewingDuration={onChangeViewingDuration}
      />

      <Separator />

      {/* Utilities */}
      <div className="grid grid-cols-2 gap-2">
        <Button type="button" variant="outline" className="h-11 gap-2 text-xs" onClick={onToggleTheme}>
          {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          <span>{theme === 'dark' ? 'Light Theme' : 'Dark Theme'}</span>
        </Button>
        <Button
          type="button"
          variant="outline"
          className="h-11 gap-2 text-xs"
          onClick={() => {
            onClose();
            onOpenSpecs();
          }}
        >
          <BookOpen className="h-4 w-4" />
          <span>Model Spec</span>
        </Button>
      </div>
    </div>
  );
};
