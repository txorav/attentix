import React, { useState, useEffect, useRef } from 'react';
import {
  AOIRegion,
  ColormapTheme,
  SavedAnalysisSnapshot,
  SaliencyTensorResult,
  ViewportMode,
  VisualMode,
} from '@/types/studio';
import { VIEWPORT_SPECS } from '../../server/capture-service';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Slider } from '@/components/ui/slider';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Separator } from '@/components/ui/separator';
import {
  ArrowLeft,
  ArrowRight,
  RotateCw,
  Globe,
  Monitor,
  Tablet,
  Smartphone,
  Flame,
  Columns,
  ExternalLink,
  Check,
  Bookmark,
  Loader2,
  AlertTriangle,
  ScanEye,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';

interface InteractiveWebsiteStudioProps {
  initialUrl: string;
  viewport: ViewportMode;
  onChangeViewport: (vp: ViewportMode) => void;
  analysisResult: SaliencyTensorResult | null;
  aois: AOIRegion[];
  imageElement: HTMLImageElement | null;
  visualMode: VisualMode;
  onChangeVisualMode: (mode: VisualMode) => void;
  colormapTheme: ColormapTheme;
  heatmapOpacity: number;
  onChangeHeatmapOpacity: (val: number) => void;
  isAnalyzing: boolean;
  onAnalyzeCurrentPage: (url: string, viewport: ViewportMode) => Promise<void>;
  onRepeatAnalysis: (url: string, viewport: ViewportMode) => Promise<void>;
  onSaveCurrentSnapshot: (notes?: string) => void;
  savedSnapshots: SavedAnalysisSnapshot[];
  onRestoreSnapshot?: (snapshot: SavedAnalysisSnapshot) => void;
}

export const InteractiveWebsiteStudio: React.FC<InteractiveWebsiteStudioProps> = ({
  initialUrl,
  viewport,
  onChangeViewport,
  analysisResult,
  aois,
  imageElement,
  heatmapOpacity,
  onChangeHeatmapOpacity,
  isAnalyzing,
  onAnalyzeCurrentPage,
  onRepeatAnalysis,
  onSaveCurrentSnapshot,
  savedSnapshots,
}) => {
  const [currentUrl, setCurrentUrl] = useState(initialUrl);
  const [urlInput, setUrlInput] = useState(initialUrl);
  const [history, setHistory] = useState<string[]>([initialUrl]);
  const [historyIndex, setHistoryIndex] = useState(0);
  const [iframeKey, setIframeKey] = useState(1);
  const [interactiveMode, setInteractiveMode] = useState<'browse' | 'overlay' | 'split'>('browse');
  const [browseSubView, setBrowseSubView] = useState<'interactive' | 'live'>('interactive');
  const [splitPos, setSplitPos] = useState(50);
  const [isSavedRecently, setIsSavedRecently] = useState(false);
  const [notesPopoverOpen, setNotesPopoverOpen] = useState(false);
  const [customNotes, setCustomNotes] = useState('');

  const stageRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (initialUrl && initialUrl !== currentUrl) {
      setCurrentUrl(initialUrl);
      setUrlInput(initialUrl);
    }
  }, [initialUrl, currentUrl]);

  const isLocalBackend =
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1' ||
      window.location.port === '3000' ||
      window.location.port === '5173');

  const activeIframeSrc = (() => {
    let target = currentUrl.trim();
    if (!/^https?:\/\//i.test(target)) {
      target = 'https://' + target;
    }
    return isLocalBackend ? `/api/proxy-web?url=${encodeURIComponent(target)}` : target;
  })();

  useEffect(() => {
    const handleMessage = (e: MessageEvent) => {
      if (!e.data || typeof e.data !== 'object') return;
      if (e.data.type === 'ATTENTIX_PROXY_URL_CHANGED' || e.data.type === 'ATTENTIX_PROXY_NAVIGATE') {
        const navigatedUrl = e.data.url;
        if (navigatedUrl && typeof navigatedUrl === 'string') {
          let cleanUrl = navigatedUrl;
          if (cleanUrl.includes('/api/proxy-web?url=')) {
            try {
              const u = new URL(cleanUrl);
              cleanUrl = u.searchParams.get('url') || cleanUrl;
            } catch {}
          }
          if (cleanUrl !== currentUrl) {
            setCurrentUrl(cleanUrl);
            setUrlInput(cleanUrl);
            setHistory((prev) => [...prev.slice(0, historyIndex + 1), cleanUrl]);
            setHistoryIndex((idx) => idx + 1);
          }
        }
      }
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [currentUrl, historyIndex]);

  const handleNavigate = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    let target = urlInput.trim();
    if (!target) return;
    if (!/^https?:\/\//i.test(target)) {
      target = 'https://' + target;
    }
    setCurrentUrl(target);
    setUrlInput(target);
    setIframeKey((k) => k + 1);
    setHistory((prev) => [...prev.slice(0, historyIndex + 1), target]);
    setHistoryIndex((i) => i + 1);
  };

  const handleBack = () => {
    if (historyIndex > 0) {
      const prevUrl = history[historyIndex - 1];
      setHistoryIndex((i) => i - 1);
      setCurrentUrl(prevUrl);
      setUrlInput(prevUrl);
      setIframeKey((k) => k + 1);
    }
  };

  const handleForward = () => {
    if (historyIndex < history.length - 1) {
      const nextUrl = history[historyIndex + 1];
      setHistoryIndex((i) => i + 1);
      setCurrentUrl(nextUrl);
      setUrlInput(nextUrl);
      setIframeKey((k) => k + 1);
    }
  };

  const handleTriggerAnalyze = async () => {
    await onAnalyzeCurrentPage(currentUrl, viewport);
    setInteractiveMode('overlay');
    toast.success('Updated page attention analysis');
  };

  const handleTriggerRepeat = async () => {
    await onRepeatAnalysis(currentUrl, viewport);
    setInteractiveMode('overlay');
    toast.success('Re-analyzed current webpage');
  };

  const handleSaveSnapshot = () => {
    onSaveCurrentSnapshot(customNotes);
    setIsSavedRecently(true);
    setNotesPopoverOpen(false);
    setCustomNotes('');
    toast.success('Snapshot saved to project history');
    setTimeout(() => setIsSavedRecently(false), 2500);
  };

  const viewportDims = VIEWPORT_SPECS[viewport] || VIEWPORT_SPECS.desktop;

  return (
    <div className="relative flex-1 w-full h-full bg-background flex flex-col overflow-hidden select-none">
      {/* Browser & Viewport Controls Header */}
      <div className="bg-card border-b border-border px-3 py-2 flex flex-wrap items-center justify-between gap-2 z-20 shrink-0">
        {/* Back/Forward/Reload + Address Bar */}
        <div className="flex items-center gap-1 flex-1 min-w-[220px] max-w-xl">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-8 w-8 shrink-0"
            onClick={handleBack}
            disabled={historyIndex <= 0}
            title="Back"
          >
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-8 w-8 shrink-0"
            onClick={handleForward}
            disabled={historyIndex >= history.length - 1}
            title="Forward"
          >
            <ArrowRight className="h-4 w-4" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-8 w-8 shrink-0"
            onClick={() => setIframeKey((k) => k + 1)}
            title="Reload"
          >
            <RotateCw className={cn('h-3.5 w-3.5', isAnalyzing && 'animate-spin text-primary')} />
          </Button>

          <form onSubmit={handleNavigate} className="flex-1 flex items-center gap-1.5 min-w-0">
            <div className="relative flex-1 min-w-0">
              <Globe className="h-3.5 w-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <Input
                type="text"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder="https://example.com"
                className="h-8 pl-8 pr-2 font-mono text-xs"
              />
            </div>
            <Button type="submit" variant="secondary" size="sm" className="h-8 px-2.5 text-xs shrink-0">
              Go
            </Button>
          </form>
        </div>

        {/* Viewport & Mode Controls */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
          {/* Viewport Switcher */}
          <div className="inline-flex items-center rounded-md bg-muted p-0.5 border border-border/60 shrink-0">
            {(
              [
                { id: 'desktop', icon: Monitor, label: 'Desktop' },
                { id: 'tablet', icon: Tablet, label: 'Tablet' },
                { id: 'mobile', icon: Smartphone, label: 'Mobile' },
              ] as const
            ).map((vp) => {
              const Icon = vp.icon;
              const active = viewport === vp.id;
              return (
                <button
                  key={vp.id}
                  type="button"
                  onClick={() => onChangeViewport(vp.id)}
                  title={vp.label}
                  className={cn(
                    'inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium transition-colors',
                    active
                      ? 'bg-background text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span className="hidden md:inline">{vp.label}</span>
                </button>
              );
            })}
          </div>

          {/* Interaction Mode Switcher */}
          <div className="inline-flex items-center rounded-md bg-muted p-0.5 border border-border/60 shrink-0">
            {(
              [
                { id: 'browse', icon: ExternalLink, label: 'Browse' },
                { id: 'overlay', icon: Flame, label: 'Heatmap' },
                { id: 'split', icon: Columns, label: 'Split' },
              ] as const
            ).map((m) => {
              const Icon = m.icon;
              const active = interactiveMode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setInteractiveMode(m.id)}
                  className={cn(
                    'inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium whitespace-nowrap transition-colors',
                    active
                      ? 'bg-background text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  <Icon className={cn('h-3.5 w-3.5', active && 'text-primary')} />
                  <span>{m.label}</span>
                </button>
              );
            })}
          </div>

          <Button
            type="button"
            size="sm"
            onClick={handleTriggerAnalyze}
            disabled={isAnalyzing}
            className="h-8 gap-1.5 text-xs shrink-0"
          >
            {isAnalyzing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ScanEye className="h-3.5 w-3.5" />}
            <span>Analyze</span>
          </Button>

          <Popover open={notesPopoverOpen} onOpenChange={setNotesPopoverOpen}>
            <PopoverTrigger asChild>
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="h-8 w-8 shrink-0"
                title="Save snapshot"
              >
                {isSavedRecently ? <Check className="h-4 w-4 text-primary" /> : <Bookmark className="h-4 w-4" />}
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-72 p-3.5 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-foreground">Save Snapshot</span>
                <span className="font-mono text-muted-foreground tabular-nums">
                  {savedSnapshots.length} saved
                </span>
              </div>
              <Input
                value={customNotes}
                onChange={(e) => setCustomNotes(e.target.value)}
                placeholder="Optional note (e.g. Hero CTA variant B)"
                className="h-8 text-xs"
              />
              <div className="flex justify-end gap-2">
                <Button type="button" variant="ghost" size="sm" onClick={() => setNotesPopoverOpen(false)}>
                  Cancel
                </Button>
                <Button type="button" size="sm" onClick={handleSaveSnapshot}>
                  Save
                </Button>
              </div>
            </PopoverContent>
          </Popover>
        </div>
      </div>

      {/* Main Web Viewport Stage */}
      <div className="flex-1 relative flex items-center justify-center p-3 sm:p-5 overflow-hidden">
        <div
          ref={stageRef}
          className="relative bg-card rounded-xl shadow-xl border border-border overflow-hidden flex flex-col transition-all duration-200"
          style={{
            width: viewport === 'mobile' ? '390px' : viewport === 'tablet' ? '768px' : '100%',
            maxWidth: viewport === 'desktop' ? '1440px' : '100%',
            height: viewport === 'mobile' ? '844px' : '100%',
            maxHeight: '100%',
          }}
        >
          {/* Compact Frame Bar */}
          <div className="h-9 bg-muted/60 border-b border-border px-3 flex items-center justify-between gap-2 text-xs shrink-0">
            <span className="font-mono text-[11px] text-muted-foreground truncate">{currentUrl}</span>

            <div className="flex items-center gap-2 shrink-0">
              {interactiveMode === 'browse' && (
                <div className="inline-flex items-center rounded bg-background p-0.5 border border-border">
                  <button
                    type="button"
                    onClick={() => setBrowseSubView('interactive')}
                    className={cn(
                      'px-2 py-0.5 rounded text-[11px] font-medium transition-colors',
                      browseSubView === 'interactive'
                        ? 'bg-primary text-primary-foreground'
                        : 'text-muted-foreground hover:text-foreground'
                    )}
                  >
                    Captured UI
                  </button>
                  <button
                    type="button"
                    onClick={() => setBrowseSubView('live')}
                    className={cn(
                      'px-2 py-0.5 rounded text-[11px] font-medium transition-colors',
                      browseSubView === 'live'
                        ? 'bg-primary text-primary-foreground'
                        : 'text-muted-foreground hover:text-foreground'
                    )}
                  >
                    Live Embed
                  </button>
                </div>
              )}

              <span className="font-mono text-[11px] text-muted-foreground tabular-nums hidden sm:inline">
                {viewportDims.width}×{viewportDims.height}
              </span>
            </div>
          </div>

          {/* Frame Content */}
          <div className="relative flex-1 w-full h-full overflow-hidden bg-background">
            {browseSubView === 'live' && (
              <div className="relative w-full h-full flex flex-col">
                <div className="bg-muted/80 border-b border-border px-3 py-1.5 flex items-center justify-between gap-2 text-xs text-muted-foreground shrink-0">
                  <div className="flex items-center gap-1.5 truncate">
                    <AlertTriangle className="h-3.5 w-3.5 text-amber-500 shrink-0" />
                    <span className="truncate">
                      Some sites block framing via X-Frame-Options. Switch to Captured UI if blank.
                    </span>
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    className="h-6 px-2 text-[11px] shrink-0"
                    onClick={() => setBrowseSubView('interactive')}
                  >
                    Captured UI
                  </Button>
                </div>
                <iframe
                  key={iframeKey}
                  src={activeIframeSrc}
                  title="Live Interactive Website"
                  sandbox="allow-same-origin allow-scripts allow-forms allow-popups"
                  className="w-full flex-1 border-0 block"
                  style={{
                    pointerEvents: interactiveMode === 'browse' || interactiveMode === 'split' ? 'auto' : 'none',
                  }}
                />
              </div>
            )}

            {(browseSubView === 'interactive' || interactiveMode === 'overlay' || interactiveMode === 'split') && (
              <div
                className={cn(
                  'absolute inset-0 overflow-auto',
                  interactiveMode === 'browse' ? 'pointer-events-auto' : 'pointer-events-none'
                )}
              >
                {imageElement ? (
                  <img
                    src={imageElement.src}
                    alt="Analyzed Page UI Layout"
                    className="w-full h-full object-cover select-none"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center">
                    <Loader2 className="h-7 w-7 text-primary animate-spin mb-3" />
                    <p className="text-sm font-medium text-foreground">Synthesizing page layout...</p>
                    <p className="text-xs text-muted-foreground mt-1 max-w-sm">
                      Extracting semantic structure and contrast matrices for {currentUrl}
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* Overlay Heatmap */}
            {interactiveMode === 'overlay' && imageElement && (
              <div
                className="absolute inset-0 pointer-events-none transition-opacity duration-150"
                style={{ opacity: heatmapOpacity }}
              >
                <img
                  src={imageElement.src}
                  alt="Saliency Heatmap Overlay"
                  className="w-full h-full object-cover mix-blend-multiply"
                />
                {analysisResult && (
                  <svg
                    className="absolute inset-0 w-full h-full"
                    viewBox={`0 0 ${imageElement.naturalWidth} ${imageElement.naturalHeight}`}
                  >
                    {aois.map((aoi) => (
                      <g key={aoi.id}>
                        <rect
                          x={aoi.x}
                          y={aoi.y}
                          width={aoi.width}
                          height={aoi.height}
                          fill={`${aoi.color}25`}
                          stroke={aoi.color}
                          strokeWidth={2}
                          strokeDasharray="4 2"
                        />
                        <g transform={`translate(${aoi.x}, ${Math.max(0, aoi.y - 20)})`}>
                          <rect
                            x={0}
                            y={0}
                            width={Math.max(100, aoi.label.length * 7 + 44)}
                            height={18}
                            rx={3}
                            fill="#0b0d14"
                            stroke={aoi.color}
                            strokeWidth={1}
                          />
                          <text
                            x={5}
                            y={12.5}
                            fill="#FFFFFF"
                            fontFamily="monospace"
                            fontSize={9}
                            fontWeight="600"
                          >
                            {aoi.label} · {aoi.shareOfAttention}%
                          </text>
                        </g>
                      </g>
                    ))}

                    {analysisResult.fixations.slice(0, 5).map((f) => (
                      <g key={f.order} transform={`translate(${f.x}, ${f.y})`}>
                        <circle cx={0} cy={0} r={16} fill="rgba(16, 185, 129, 0.22)" />
                        <circle cx={0} cy={0} r={10} fill="#0b0d14" stroke="#10b981" strokeWidth={2} />
                        <text
                          textAnchor="middle"
                          dy=".35em"
                          fill="#10b981"
                          fontSize={10}
                          fontWeight="bold"
                          fontFamily="monospace"
                        >
                          {f.order}
                        </text>
                      </g>
                    ))}
                  </svg>
                )}
              </div>
            )}

            {/* Split Compare */}
            {interactiveMode === 'split' && imageElement && (
              <>
                <div
                  className="absolute inset-y-0 right-0 pointer-events-none overflow-hidden border-l-2 border-primary"
                  style={{ width: `${100 - splitPos}%` }}
                >
                  <div
                    className="absolute inset-y-0 right-0"
                    style={{ width: `${(100 / Math.max(1, 100 - splitPos)) * 100}%`, maxWidth: 'none' }}
                  >
                    <img
                      src={imageElement.src}
                      alt="Split Attention View"
                      className="w-full h-full object-cover"
                    />
                  </div>
                </div>

                <div
                  className="absolute inset-y-0 cursor-ew-resize z-30 flex items-center justify-center touch-none"
                  style={{ left: `calc(${splitPos}% - 14px)`, width: '28px' }}
                  onPointerDown={(e) => {
                    const target = e.currentTarget;
                    target.setPointerCapture(e.pointerId);
                    const onMove = (moveEvt: PointerEvent) => {
                      const rect = stageRef.current?.getBoundingClientRect();
                      if (!rect) return;
                      const pct = Math.max(10, Math.min(90, ((moveEvt.clientX - rect.left) / rect.width) * 100));
                      setSplitPos(pct);
                    };
                    const onUp = () => {
                      window.removeEventListener('pointermove', onMove);
                      window.removeEventListener('pointerup', onUp);
                    };
                    window.addEventListener('pointermove', onMove);
                    window.addEventListener('pointerup', onUp);
                  }}
                >
                  <div className="w-0.5 h-full bg-primary flex items-center justify-center">
                    <div className="h-7 w-7 rounded-full bg-primary text-primary-foreground flex items-center justify-center shadow-md text-xs font-bold">
                      ↔
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>

        {/* Floating Opacity Bar in Overlay Mode */}
        {interactiveMode === 'overlay' && (
          <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-30 flex items-center gap-3 rounded-lg border border-border bg-card/95 backdrop-blur-md px-3.5 py-2 shadow-lg text-xs">
            <span className="text-muted-foreground whitespace-nowrap">Opacity</span>
            <Slider
              min={0.1}
              max={1.0}
              step={0.05}
              value={[heatmapOpacity]}
              onValueChange={([v]) => onChangeHeatmapOpacity(v)}
              className="w-24"
            />
            <span className="font-mono font-medium tabular-nums w-8 text-right">
              {Math.round(heatmapOpacity * 100)}%
            </span>
            <Separator orientation="vertical" className="h-4" />
            <Button type="button" variant="secondary" size="sm" className="h-7 px-2.5 text-xs" onClick={handleTriggerRepeat}>
              Re-run
            </Button>
          </div>
        )}
      </div>
    </div>
  );
};
