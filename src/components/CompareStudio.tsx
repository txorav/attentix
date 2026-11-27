import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AOIRegion,
  ColormapTheme,
  DomainPreset,
  ModelTier,
  SaliencyTensorResult,
  SavedAnalysisSnapshot,
  ScriptDirection,
  ViewingDuration,
} from '@/types/studio';
import { StudioProject } from '@/services/project-storage';
import { executeSaliencyAnalysis } from '@/engine/saliency-client';
import { renderAttentionHeatmapRGBA } from '@/engine/saliency-core';
import {
  computeSaliencyDiff,
  hydrateSaliencyMap,
  renderAttentionDiffRGBA,
  SaliencyDiffResult,
} from '@/engine/saliency-diff';
import { PROCEDURAL_STUDIO_SAMPLES } from '@/data/procedural-samples';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import { Progress } from '@/components/ui/progress';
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
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import {
  ArrowDownRight,
  ArrowLeftRight,
  ArrowUpRight,
  Bookmark,
  Columns2,
  Diff,
  Download,
  FileSpreadsheet,
  Footprints,
  Image as ImageIcon,
  Link2,
  Link2Off,
  Loader2,
  Maximize2,
  Minus,
  PanelRightClose,
  PanelRightOpen,
  Sliders,
  SlidersHorizontal,
  Sparkles,
  Square,
  Upload,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';

const COMPARE_COLORMAPS: { id: ColormapTheme; label: string; swatch: string }[] = [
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

export type CompareLayoutMode = 'side_by_side' | 'diff_map' | 'curtain';
type CompareRenderMode = 'heatmap' | 'fog_of_war' | 'original';

export interface CompareCandidate {
  id: string;
  group: 'live' | 'active_snapshots' | 'other_snapshots' | 'projects' | 'custom';
  label: string;
  sublabel: string;
  imageDataUrl: string;
  domainPreset: DomainPreset;
  modelTier: ModelTier;
  scriptDirection: ScriptDirection;
  viewingDuration: ViewingDuration;
  aois: AOIRegion[];
  analysisResult: SaliencyTensorResult | null;
  clarityScore?: number;
  cognitiveLoadScore?: number;
  colorLoadScore?: number;
  shapeLoadScore?: number;
  textLoadScore?: number;
  timestamp: number;
}

interface HydratedSlotData {
  candidateId: string;
  image: HTMLImageElement;
  baseRgba: Uint8ClampedArray;
  width: number;
  height: number;
  analysis: SaliencyTensorResult;
  aois: AOIRegion[];
}

export interface CompareStudioProps {
  projects: StudioProject[];
  activeProject: StudioProject | null;
  liveImageElement: HTMLImageElement | null;
  liveAnalysis: SaliencyTensorResult | null;
  liveAois: AOIRegion[];
  liveTitle: string;
  domainPreset: DomainPreset;
  modelTier: ModelTier;
  scriptDirection: ScriptDirection;
  viewingDuration: ViewingDuration;
  initialSlotAId?: string | null;
  initialSlotBId?: string | null;
  onSaveCurrentSnapshot?: () => void;
}

function formatShortTime(ts: number): string {
  return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function extractImageRgba(img: HTMLImageElement): {
  rgba: Uint8ClampedArray;
  width: number;
  height: number;
} {
  const width = img.naturalWidth || img.width;
  const height = img.naturalHeight || img.height;
  const off = document.createElement('canvas');
  off.width = width;
  off.height = height;
  const ctx = off.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Could not initialize 2D context');
  ctx.drawImage(img, 0, 0, width, height);
  const imgData = ctx.getImageData(0, 0, width, height);
  return { rgba: new Uint8ClampedArray(imgData.data), width, height };
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load snapshot image'));
    img.src = src;
  });
}

function drawOverlaysOnCanvas(
  ctx: CanvasRenderingContext2D,
  analysis: SaliencyTensorResult,
  aois: AOIRegion[],
  showScanpath: boolean,
  showAois: boolean
) {
  const width = analysis.width;

  if (showAois && aois.length > 0) {
    ctx.save();
    for (const aoi of aois) {
      ctx.strokeStyle = aoi.color || '#10b981';
      ctx.lineWidth = Math.max(2, width / 420);
      ctx.strokeRect(aoi.x, aoi.y, aoi.width, aoi.height);
      ctx.fillStyle = `${aoi.color || '#10b981'}22`;
      ctx.fillRect(aoi.x, aoi.y, aoi.width, aoi.height);

      const fontSize = Math.max(11, Math.round(width / 75));
      ctx.font = `600 ${fontSize}px "Plus Jakarta Sans", sans-serif`;
      const tagText = `${aoi.label} (${aoi.shareOfAttention}%)`;
      const metrics = ctx.measureText(tagText);
      const padX = 6;
      const boxH = fontSize + 8;
      const boxY = Math.max(0, aoi.y - boxH - 2);
      ctx.fillStyle = 'rgba(10, 14, 22, 0.85)';
      ctx.fillRect(aoi.x, boxY, metrics.width + padX * 2, boxH);
      ctx.fillStyle = '#f8fafc';
      ctx.fillText(tagText, aoi.x + padX, boxY + fontSize + 1);
    }
    ctx.restore();
  }

  if (showScanpath && analysis.fixations && analysis.fixations.length > 0) {
    const fixations = analysis.fixations;
    ctx.save();
    ctx.beginPath();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
    ctx.lineWidth = Math.max(2, width / 420);
    ctx.setLineDash([6, 4]);
    fixations.forEach((f, idx) => {
      if (idx === 0) ctx.moveTo(f.x, f.y);
      else ctx.lineTo(f.x, f.y);
    });
    ctx.stroke();
    ctx.setLineDash([]);

    const baseR = Math.max(12, Math.round(width / 62));
    fixations.forEach((f) => {
      ctx.beginPath();
      ctx.arc(f.x, f.y, baseR, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
      ctx.fill();
      ctx.lineWidth = Math.max(2, width / 450);
      ctx.strokeStyle = '#10b981';
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.font = `700 ${Math.round(baseR * 0.95)}px "JetBrains Mono", monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(f.order), f.x, f.y + 0.5);
    });
    ctx.restore();
  }
}

function DeltaPillText({
  delta,
  unit = 'pts',
  higherIsBetter = true,
}: {
  delta: number;
  unit?: string;
  higherIsBetter?: boolean;
}) {
  const rounded = Number(delta.toFixed(1));
  if (Math.abs(rounded) < 0.1) {
    return (
      <span className="inline-flex items-center gap-0.5 font-mono text-xs tabular-nums text-muted-foreground">
        <Minus className="h-3 w-3" />
        <span>0 {unit}</span>
      </span>
    );
  }
  const isPositive = rounded > 0;
  const isImproved = higherIsBetter ? isPositive : !isPositive;
  const Icon = isPositive ? ArrowUpRight : ArrowDownRight;

  return (
    <span
      className={cn(
        'inline-flex items-center gap-0.5 font-mono text-xs font-semibold tabular-nums',
        isImproved
          ? 'text-emerald-600 dark:text-emerald-400'
          : 'text-rose-600 dark:text-rose-400'
      )}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" />
      <span>
        {isPositive ? `+${rounded}` : rounded} {unit}
      </span>
    </span>
  );
}

export const CompareStudio: React.FC<CompareStudioProps> = ({
  projects,
  activeProject,
  liveImageElement,
  liveAnalysis,
  liveAois,
  liveTitle,
  domainPreset,
  modelTier,
  scriptDirection,
  viewingDuration,
  initialSlotAId,
  initialSlotBId,
  onSaveCurrentSnapshot,
}) => {
  // Custom ad-hoc uploaded/benchmark candidates created directly inside Compare mode
  const [customCandidates, setCustomCandidates] = useState<CompareCandidate[]>([]);

  // Build unified list of comparable snapshots & project versions
  const candidates = useMemo<CompareCandidate[]>(() => {
    const list: CompareCandidate[] = [];

    if (liveImageElement?.src || activeProject?.imageDataUrl) {
      list.push({
        id: 'live:current',
        group: 'live',
        label: `Current Studio — ${liveTitle}`,
        sublabel: liveAnalysis
          ? `Live · Clarity ${liveAnalysis.clarityScore}% · Load ${liveAnalysis.cognitiveLoadScore}%`
          : 'Live workspace state',
        imageDataUrl: liveImageElement?.src || activeProject?.imageDataUrl || '',
        domainPreset,
        modelTier,
        scriptDirection,
        viewingDuration,
        aois: liveAois,
        analysisResult: liveAnalysis,
        clarityScore: liveAnalysis?.clarityScore,
        cognitiveLoadScore: liveAnalysis?.cognitiveLoadScore,
        colorLoadScore: liveAnalysis?.colorLoadScore,
        shapeLoadScore: liveAnalysis?.shapeLoadScore,
        textLoadScore: liveAnalysis?.textLoadScore,
        timestamp: Date.now(),
      });
    }

    // Active project's saved snapshots
    const activeSnaps = activeProject?.savedAnalyses || [];
    activeSnaps.forEach((snap: SavedAnalysisSnapshot, idx: number) => {
      const imgUrl = snap.imageDataUrl || activeProject?.imageDataUrl || '';
      if (!imgUrl) return;
      list.push({
        id: `snap:${snap.id}`,
        group: 'active_snapshots',
        label: `${snap.pageTitle || `Snapshot #${activeSnaps.length - idx}`} (${formatShortTime(snap.timestamp)})`,
        sublabel: `Clarity ${snap.clarityScore}% · Load ${snap.cognitiveLoadScore}%`,
        imageDataUrl: imgUrl,
        domainPreset: snap.domainPreset || activeProject?.domainPreset || domainPreset,
        modelTier: snap.modelTier || activeProject?.modelTier || modelTier,
        scriptDirection: snap.scriptDirection || activeProject?.scriptDirection || scriptDirection,
        viewingDuration: snap.viewingDuration || activeProject?.viewingDuration || viewingDuration,
        aois: snap.aois || [],
        analysisResult: snap.analysisResult || null,
        clarityScore: snap.clarityScore,
        cognitiveLoadScore: snap.cognitiveLoadScore,
        colorLoadScore: snap.colorLoadScore,
        shapeLoadScore: snap.shapeLoadScore,
        textLoadScore: snap.textLoadScore,
        timestamp: snap.timestamp,
      });
    });

    // Other projects' saved snapshots
    projects.forEach((proj) => {
      if (proj.id === activeProject?.id) return;
      (proj.savedAnalyses || []).forEach((snap) => {
        const imgUrl = snap.imageDataUrl || proj.imageDataUrl || '';
        if (!imgUrl) return;
        list.push({
          id: `snap:${snap.id}`,
          group: 'other_snapshots',
          label: `${proj.name} · ${formatShortTime(snap.timestamp)}`,
          sublabel: `Snapshot · Clarity ${snap.clarityScore}% · Load ${snap.cognitiveLoadScore}%`,
          imageDataUrl: imgUrl,
          domainPreset: snap.domainPreset || proj.domainPreset,
          modelTier: snap.modelTier || proj.modelTier || 'hybrid',
          scriptDirection: snap.scriptDirection || proj.scriptDirection || 'ltr',
          viewingDuration: snap.viewingDuration || proj.viewingDuration || '3s',
          aois: snap.aois || [],
          analysisResult: snap.analysisResult || null,
          clarityScore: snap.clarityScore,
          cognitiveLoadScore: snap.cognitiveLoadScore,
          colorLoadScore: snap.colorLoadScore,
          shapeLoadScore: snap.shapeLoadScore,
          textLoadScore: snap.textLoadScore,
          timestamp: snap.timestamp,
        });
      });
    });

    // All saved workspace projects (so users can compare any two project versions immediately)
    projects.forEach((proj) => {
      if (!proj.imageDataUrl) return;
      // Avoid duplicating active project if live:current already represents it
      if (proj.id === activeProject?.id) return;
      list.push({
        id: `proj:${proj.id}`,
        group: 'projects',
        label: proj.name,
        sublabel: proj.metrics
          ? `Project · Clarity ${proj.metrics.clarityScore}% · Load ${proj.metrics.cognitiveLoadScore}%`
          : `Project · ${proj.width}×${proj.height}`,
        imageDataUrl: proj.imageDataUrl,
        domainPreset: proj.domainPreset,
        modelTier: proj.modelTier || 'hybrid',
        scriptDirection: proj.scriptDirection || 'ltr',
        viewingDuration: proj.viewingDuration || '3s',
        aois: proj.aois || [],
        analysisResult: null,
        clarityScore: proj.metrics?.clarityScore,
        cognitiveLoadScore: proj.metrics?.cognitiveLoadScore,
        colorLoadScore: proj.metrics?.colorLoadScore,
        shapeLoadScore: proj.metrics?.shapeLoadScore,
        textLoadScore: proj.metrics?.textLoadScore,
        timestamp: proj.updatedAt,
      });
    });

    return [...list, ...customCandidates];
  }, [
    liveImageElement,
    liveAnalysis,
    liveAois,
    liveTitle,
    activeProject,
    projects,
    domainPreset,
    modelTier,
    scriptDirection,
    viewingDuration,
    customCandidates,
  ]);

  // Selected candidate IDs for Version A (Baseline) & Version B (Variant)
  const [slotAId, setSlotAId] = useState<string>('');
  const [slotBId, setSlotBId] = useState<string>('');

  // Smart default pairing on mount / when initialSlotAId or initialSlotBId changes
  useEffect(() => {
    if (candidates.length === 0) return;

    const findMatch = (seed: string | null | undefined) => {
      if (!seed) return null;
      return (
        candidates.find((c) => c.id === seed) ||
        candidates.find((c) => c.id === `snap:${seed}`) ||
        candidates.find((c) => c.id === `proj:${seed}`) ||
        null
      );
    };

    if (initialSlotAId || initialSlotBId) {
      const matchA = findMatch(initialSlotAId);
      const matchB = findMatch(initialSlotBId);
      if (matchA && matchB) {
        setSlotAId(matchA.id);
        setSlotBId(matchB.id);
        return;
      }
      if (matchA) {
        setSlotAId(matchA.id);
        setSlotBId(candidates.find((c) => c.id === 'live:current' && c.id !== matchA.id)?.id || candidates[0].id);
        return;
      }
      if (matchB) {
        setSlotAId(matchB.id);
        setSlotBId(candidates.find((c) => c.id === 'live:current')?.id || candidates[0].id);
        return;
      }
    }

    const activeSnaps = candidates.filter((c) => c.group === 'active_snapshots');
    setSlotAId((prev) => {
      if (prev && candidates.some((c) => c.id === prev)) return prev;
      if (activeSnaps.length >= 2) return activeSnaps[1].id;
      if (activeSnaps.length === 1) return activeSnaps[0].id;
      return candidates[0].id;
    });

    setSlotBId((prev) => {
      if (prev && candidates.some((c) => c.id === prev)) return prev;
      if (activeSnaps.length >= 2) return activeSnaps[0].id;
      if (activeSnaps.length === 1) {
        return candidates.find((c) => c.id === 'live:current')?.id || candidates[0].id;
      }
      if (candidates.length >= 2) return candidates[1].id;
      return '';
    });
  }, [candidates, initialSlotAId, initialSlotBId]);

  const candidateA = useMemo(
    () => candidates.find((c) => c.id === slotAId) || null,
    [candidates, slotAId]
  );
  const candidateB = useMemo(
    () => candidates.find((c) => c.id === slotBId) || null,
    [candidates, slotBId]
  );

  // Hydrated visual + tensor state for Slot A and Slot B
  const [slotAData, setSlotAData] = useState<HydratedSlotData | null>(null);
  const [slotBData, setSlotBData] = useState<HydratedSlotData | null>(null);
  const [loadingA, setLoadingA] = useState(false);
  const [loadingB, setLoadingB] = useState(false);

  // Compare View Controls
  const [layoutMode, setLayoutMode] = useState<CompareLayoutMode>('side_by_side');
  const [renderMode, setRenderMode] = useState<CompareRenderMode>('heatmap');
  const [colormap, setColormap] = useState<ColormapTheme>('turbo');
  const [opacity, setOpacity] = useState<number>(0.8);
  const [diffThreshold, setDiffThreshold] = useState<number>(0.05);
  const [showContours, setShowContours] = useState<boolean>(true);
  const [showScanpath, setShowScanpath] = useState<boolean>(true);
  const [showAois, setShowAois] = useState<boolean>(false);
  const [syncViewport, setSyncViewport] = useState<boolean>(true);
  const [showMetricsRail, setShowMetricsRail] = useState<boolean>(true);
  const [dragOverSlot, setDragOverSlot] = useState<'A' | 'B' | null>(null);

  // Shared / Independent Zoom & Pan
  const [zoomA, setZoomA] = useState(1);
  const [panA, setPanA] = useState({ x: 0, y: 0 });
  const [zoomB, setZoomB] = useState(1);
  const [panB, setPanB] = useState({ x: 0, y: 0 });
  const [curtainPos, setCurtainPos] = useState(0.5);

  // Synchronized normalized crosshair probe [0..1, 0..1]
  const [probe, setProbe] = useState<{ nx: number; ny: number } | null>(null);

  // Canvas & container refs
  const canvasARef = useRef<HTMLCanvasElement>(null);
  const canvasBRef = useRef<HTMLCanvasElement>(null);
  const diffCanvasRef = useRef<HTMLCanvasElement>(null);
  const curtainCanvasRef = useRef<HTMLCanvasElement>(null);
  const curtainOffARef = useRef<HTMLCanvasElement | null>(null);
  const curtainOffBRef = useRef<HTMLCanvasElement | null>(null);
  const [curtainCacheVer, setCurtainCacheVer] = useState(0);
  const uploadARef = useRef<HTMLInputElement>(null);
  const uploadBRef = useRef<HTMLInputElement>(null);
  const draggingPaneRef = useRef<{ pane: 'A' | 'B'; startX: number; startY: number; origX: number; origY: number } | null>(null);
  const draggingCurtainRef = useRef<boolean>(false);

  // Hydrate a CompareCandidate into full image + Float32Array saliency tensor
  const hydrateCandidate = useCallback(
    async (candidate: CompareCandidate): Promise<HydratedSlotData> => {
      const image = await loadImageElement(candidate.imageDataUrl);
      const { rgba, width, height } = extractImageRgba(image);

      // Check if in-memory Float32Array saliencyMap is already valid for this image
      const existing = candidate.analysisResult;
      const hydratedMap = existing
        ? hydrateSaliencyMap(existing.saliencyMap, width * height)
        : null;

      let analysis: SaliencyTensorResult;
      if (existing && hydratedMap && existing.width === width && existing.height === height) {
        analysis = { ...existing, saliencyMap: hydratedMap };
      } else {
        analysis = await executeSaliencyAnalysis(rgba, width, height, {
          domainPreset: candidate.domainPreset,
          modelTier: candidate.modelTier,
          scriptDirection: candidate.scriptDirection,
          viewingDuration: candidate.viewingDuration,
        });
      }

      return {
        candidateId: candidate.id,
        image,
        baseRgba: rgba,
        width,
        height,
        analysis,
        aois: candidate.aois || [],
      };
    },
    []
  );

  useEffect(() => {
    if (!candidateA || !candidateA.imageDataUrl) {
      setSlotAData(null);
      return;
    }
    let active = true;
    setLoadingA(true);
    hydrateCandidate(candidateA)
      .then((data) => {
        if (active) setSlotAData(data);
      })
      .catch((err) => {
        if (active && !err?.cancelled) {
          console.error('Failed to hydrate Slot A:', err);
        }
      })
      .finally(() => {
        if (active) setLoadingA(false);
      });
    return () => {
      active = false;
    };
  }, [candidateA, hydrateCandidate]);

  useEffect(() => {
    if (!candidateB || !candidateB.imageDataUrl) {
      setSlotBData(null);
      return;
    }
    let active = true;
    setLoadingB(true);
    hydrateCandidate(candidateB)
      .then((data) => {
        if (active) setSlotBData(data);
      })
      .catch((err) => {
        if (active && !err?.cancelled) {
          console.error('Failed to hydrate Slot B:', err);
        }
      })
      .finally(() => {
        if (active) setLoadingB(false);
      });
    return () => {
      active = false;
    };
  }, [candidateB, hydrateCandidate]);

  // Compute spatial diff whenever both slots are hydrated
  const spatialDiff = useMemo<SaliencyDiffResult | null>(() => {
    if (!slotAData || !slotBData) return null;
    return computeSaliencyDiff(
      slotAData.analysis.saliencyMap,
      slotAData.width,
      slotAData.height,
      slotBData.analysis.saliencyMap,
      slotBData.width,
      slotBData.height
    );
  }, [slotAData, slotBData]);

  // Render Side-by-Side Canvas A
  useEffect(() => {
    if (layoutMode !== 'side_by_side' || !slotAData || !canvasARef.current) return;
    const canvas = canvasARef.current;
    canvas.width = slotAData.width;
    canvas.height = slotAData.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const rgba = renderAttentionHeatmapRGBA(
      slotAData.baseRgba,
      slotAData.analysis.saliencyMap,
      slotAData.width,
      slotAData.height,
      {
        mode: renderMode,
        colormap,
        opacity,
        threshold: renderMode === 'fog_of_war' ? 0.32 : 0.12,
        darkenBase: 0.36,
        showContours,
      }
    );
    ctx.putImageData(new ImageData(new Uint8ClampedArray(rgba), slotAData.width, slotAData.height), 0, 0);
    drawOverlaysOnCanvas(ctx, slotAData.analysis, slotAData.aois, showScanpath, showAois);
  }, [layoutMode, slotAData, renderMode, colormap, opacity, showContours, showScanpath, showAois]);

  // Render Side-by-Side Canvas B
  useEffect(() => {
    if (layoutMode !== 'side_by_side' || !slotBData || !canvasBRef.current) return;
    const canvas = canvasBRef.current;
    canvas.width = slotBData.width;
    canvas.height = slotBData.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const rgba = renderAttentionHeatmapRGBA(
      slotBData.baseRgba,
      slotBData.analysis.saliencyMap,
      slotBData.width,
      slotBData.height,
      {
        mode: renderMode,
        colormap,
        opacity,
        threshold: renderMode === 'fog_of_war' ? 0.32 : 0.12,
        darkenBase: 0.36,
        showContours,
      }
    );
    ctx.putImageData(new ImageData(new Uint8ClampedArray(rgba), slotBData.width, slotBData.height), 0, 0);
    drawOverlaysOnCanvas(ctx, slotBData.analysis, slotBData.aois, showScanpath, showAois);
  }, [layoutMode, slotBData, renderMode, colormap, opacity, showContours, showScanpath, showAois]);

  // Render Diverging Spatial Difference Map (B - A)
  useEffect(() => {
    if (layoutMode !== 'diff_map' || !slotAData || !slotBData || !spatialDiff || !diffCanvasRef.current) {
      return;
    }
    const canvas = diffCanvasRef.current;
    const w = spatialDiff.width;
    const h = spatialDiff.height;
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Draw Version B scaled to Version A's grid as the visual substrate for the shift overlay
    const baseCanvas = document.createElement('canvas');
    baseCanvas.width = w;
    baseCanvas.height = h;
    const baseCtx = baseCanvas.getContext('2d');
    if (!baseCtx) return;
    baseCtx.drawImage(slotBData.image, 0, 0, w, h);
    const substrateRgba = new Uint8ClampedArray(baseCtx.getImageData(0, 0, w, h).data);

    const diffRgba = renderAttentionDiffRGBA(substrateRgba, spatialDiff.diffMap, w, h, {
      opacity: Math.max(0.35, opacity),
      threshold: diffThreshold,
      darkenBase: 0.48,
    });
    ctx.putImageData(new ImageData(new Uint8ClampedArray(diffRgba), w, h), 0, 0);
  }, [layoutMode, slotAData, slotBData, spatialDiff, opacity, diffThreshold]);

  // Pre-render cached offscreen canvases for Swipe Curtain so scrubbing stays silky 120fps
  useEffect(() => {
    if (layoutMode !== 'curtain' || !slotAData || !slotBData) return;

    const buildOffscreen = (slot: HydratedSlotData) => {
      const rgba = renderAttentionHeatmapRGBA(
        slot.baseRgba,
        slot.analysis.saliencyMap,
        slot.width,
        slot.height,
        {
          mode: renderMode,
          colormap,
          opacity,
          threshold: renderMode === 'fog_of_war' ? 0.32 : 0.12,
          darkenBase: 0.36,
          showContours,
        }
      );
      const off = document.createElement('canvas');
      off.width = slot.width;
      off.height = slot.height;
      const offCtx = off.getContext('2d');
      if (offCtx) {
        offCtx.putImageData(new ImageData(new Uint8ClampedArray(rgba), slot.width, slot.height), 0, 0);
        drawOverlaysOnCanvas(offCtx, slot.analysis, slot.aois, showScanpath, showAois);
      }
      return off;
    };

    curtainOffARef.current = buildOffscreen(slotAData);
    curtainOffBRef.current = buildOffscreen(slotBData);
    setCurtainCacheVer((v) => v + 1);
  }, [layoutMode, slotAData, slotBData, renderMode, colormap, opacity, showContours, showScanpath, showAois]);

  // Composite Swipe Curtain from cached offscreen canvases (GPU-accelerated drawImage only)
  useEffect(() => {
    if (layoutMode !== 'curtain' || !slotAData || !slotBData || !curtainCanvasRef.current) return;
    const offA = curtainOffARef.current;
    const offB = curtainOffBRef.current;
    if (!offA || !offB) return;

    const canvas = curtainCanvasRef.current;
    const w = slotAData.width;
    const h = slotAData.height;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(offB, 0, 0, w, h);

    const splitX = Math.round(w * curtainPos);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, splitX, h);
    ctx.clip();
    ctx.drawImage(offA, 0, 0, w, h);
    ctx.restore();

    ctx.save();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = Math.max(2, w / 450);
    ctx.beginPath();
    ctx.moveTo(splitX, 0);
    ctx.lineTo(splitX, h);
    ctx.stroke();
    ctx.restore();
  }, [layoutMode, slotAData, slotBData, curtainPos, curtainCacheVer]);

  // Shared helper for file input or drag-and-drop image upload into Slot A or Slot B
  const loadFileIntoSlot = useCallback(
    (slot: 'A' | 'B', file: File) => {
      if (!file.type.startsWith('image/')) {
        toast.error('Please drop an image file (PNG, JPG, WebP)');
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result !== 'string') return;
        const newId = `custom:${Date.now()}_${slot}`;
        const cleanName = file.name.replace(/\.[^/.]+$/, '') || `Uploaded Variant ${slot}`;
        const custom: CompareCandidate = {
          id: newId,
          group: 'custom',
          label: cleanName,
          sublabel: 'Uploaded for comparison',
          imageDataUrl: reader.result,
          domainPreset,
          modelTier,
          scriptDirection,
          viewingDuration,
          aois: [],
          analysisResult: null,
          timestamp: Date.now(),
        };
        setCustomCandidates((prev) => [...prev, custom]);
        if (slot === 'A') setSlotAId(newId);
        else setSlotBId(newId);
        toast.success(`Loaded "${cleanName}" into Version ${slot}`);
      };
      reader.readAsDataURL(file);
    },
    [domainPreset, modelTier, scriptDirection, viewingDuration]
  );

  const handleUploadIntoSlot = (slot: 'A' | 'B', e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    loadFileIntoSlot(slot, file);
    e.target.value = '';
  };

  const handlePaneDrop = (slot: 'A' | 'B', e: React.DragEvent) => {
    e.preventDefault();
    setDragOverSlot(null);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      loadFileIntoSlot(slot, file);
    }
  };

  // Load a procedural benchmark directly into Slot B for quick comparison
  const handleLoadBenchmarkIntoB = (sampleId: string) => {
    const sample = PROCEDURAL_STUDIO_SAMPLES.find((s) => s.id === sampleId);
    if (!sample) return;
    const newId = `custom:bench_${sample.id}_${Date.now()}`;
    const custom: CompareCandidate = {
      id: newId,
      group: 'custom',
      label: sample.name,
      sublabel: `Benchmark · ${sample.category}`,
      imageDataUrl: sample.generateDataUrl(),
      domainPreset: sample.domainPreset,
      modelTier,
      scriptDirection,
      viewingDuration,
      aois: [],
      analysisResult: null,
      timestamp: Date.now(),
    };
    setCustomCandidates((prev) => [...prev, custom]);
    setSlotBId(newId);
    toast.success(`Loaded "${sample.name}" into Version B`);
  };

  const handleSwapSlots = useCallback(() => {
    setSlotAId((prevA) => {
      setSlotBId(prevA);
      return slotBId;
    });
  }, [slotBId]);

  const applyZoom = (delta: number) => {
    setZoomA((z) => Number(Math.max(0.5, Math.min(3.0, z + delta)).toFixed(2)));
    setZoomB((z) => Number(Math.max(0.5, Math.min(3.0, z + delta)).toFixed(2)));
  };

  const resetView = useCallback(() => {
    setZoomA(1);
    setPanA({ x: 0, y: 0 });
    setZoomB(1);
    setPanB({ x: 0, y: 0 });
    setCurtainPos(0.5);
  }, []);

  // Keyboard shortcuts for fast expert navigation in Compare mode
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === '1') {
        setLayoutMode('side_by_side');
      } else if (e.key === '2') {
        setLayoutMode('diff_map');
      } else if (e.key === '3') {
        setLayoutMode('curtain');
      } else if (e.key === 's' || e.key === 'S') {
        if (slotAId && slotBId) handleSwapSlots();
      } else if (e.key === 'r' || e.key === 'R') {
        resetView();
      } else if (layoutMode === 'curtain' && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
        e.preventDefault();
        const step = e.shiftKey ? 0.1 : 0.025;
        setCurtainPos((p) =>
          Math.max(0.02, Math.min(0.98, p + (e.key === 'ArrowRight' ? step : -step)))
        );
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [layoutMode, slotAId, slotBId, handleSwapSlots, resetView]);

  // Pointer pan + synchronized hover probe handlers for panes A & B
  const handlePanePointerDown = (pane: 'A' | 'B', e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {}
    const orig = pane === 'A' ? panA : panB;
    draggingPaneRef.current = {
      pane,
      startX: e.clientX,
      startY: e.clientY,
      origX: orig.x,
      origY: orig.y,
    };
  };

  const handlePanePointerMove = (
    pane: 'A' | 'B',
    canvas: HTMLCanvasElement | null,
    e: React.PointerEvent
  ) => {
    if (draggingPaneRef.current && draggingPaneRef.current.pane === pane) {
      const dx = e.clientX - draggingPaneRef.current.startX;
      const dy = e.clientY - draggingPaneRef.current.startY;
      const next = { x: draggingPaneRef.current.origX + dx, y: draggingPaneRef.current.origY + dy };
      if (syncViewport) {
        setPanA(next);
        setPanB(next);
      } else if (pane === 'A') {
        setPanA(next);
      } else {
        setPanB(next);
      }
      return;
    }

    if (canvas) {
      const rect = canvas.getBoundingClientRect();
      const nx = (e.clientX - rect.left) / rect.width;
      const ny = (e.clientY - rect.top) / rect.height;
      if (nx >= 0 && nx <= 1 && ny >= 0 && ny <= 1) {
        setProbe({ nx, ny });
      } else {
        setProbe(null);
      }
    }
  };

  const handlePanePointerUp = (e?: React.PointerEvent<HTMLDivElement>) => {
    if (e) {
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {}
    }
    draggingPaneRef.current = null;
  };

  const handlePaneWheel = (pane: 'A' | 'B', e: React.WheelEvent) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    const step = e.deltaY < 0 ? 0.15 : -0.15;
    if (syncViewport) {
      applyZoom(step);
    } else if (pane === 'A') {
      setZoomA((z) => Number(Math.max(0.5, Math.min(3.0, z + step)).toFixed(2)));
    } else {
      setZoomB((z) => Number(Math.max(0.5, Math.min(3.0, z + step)).toFixed(2)));
    }
  };

  // Sample exact attention value at normalized probe coordinates for A and B
  const probeReadout = useMemo(() => {
    if (!probe) return null;
    const sampleVal = (slot: HydratedSlotData | null) => {
      if (!slot) return null;
      const x = Math.min(slot.width - 1, Math.max(0, Math.round(probe.nx * (slot.width - 1))));
      const y = Math.min(slot.height - 1, Math.max(0, Math.round(probe.ny * (slot.height - 1))));
      return Math.round((slot.analysis.saliencyMap[y * slot.width + x] || 0) * 100);
    };
    const valA = sampleVal(slotAData);
    const valB = sampleVal(slotBData);
    return {
      valA,
      valB,
      delta: valA !== null && valB !== null ? valB - valA : null,
    };
  }, [probe, slotAData, slotBData]);

  // Metrics & Objective Verdict calculation
  const metricsComparison = useMemo(() => {
    const a = slotAData?.analysis;
    const b = slotBData?.analysis;
    if (!a || !b) return null;

    const clarityDelta = b.clarityScore - a.clarityScore;
    const loadDelta = b.cognitiveLoadScore - a.cognitiveLoadScore;
    const colorDelta = (b.colorLoadScore ?? 0) - (a.colorLoadScore ?? 0);
    const shapeDelta = (b.shapeLoadScore ?? 0) - (a.shapeLoadScore ?? 0);
    const textDelta = (b.textLoadScore ?? 0) - (a.textLoadScore ?? 0);
    const fixDelta = (b.fixations?.length ?? 0) - (a.fixations?.length ?? 0);

    let verdictHeading = 'Comparable Attention Distribution';
    let verdictBody =
      'Both versions fall within ±3 pts on clarity and cognitive load. Spatial differences are minor.';

    if (clarityDelta >= 3 && loadDelta <= -3) {
      verdictHeading = 'Version B Improves Clarity & Cuts Load';
      verdictBody = `Version B gains +${clarityDelta} pts in visual clarity while reducing cognitive load by ${Math.abs(loadDelta)} pts.`;
    } else if (clarityDelta <= -3 && loadDelta >= 3) {
      verdictHeading = 'Version A Maintains Stronger Hierarchy';
      verdictBody = `Version A leads by +${Math.abs(clarityDelta)} pts in clarity with ${loadDelta} pts lower cognitive load than Version B.`;
    } else if (clarityDelta >= 3) {
      verdictHeading = 'Version B Delivers Higher Visual Clarity';
      verdictBody = `Version B focuses gaze +${clarityDelta} pts more cleanly on primary focal areas.`;
    } else if (clarityDelta <= -3) {
      verdictHeading = 'Version A Delivers Higher Visual Clarity';
      verdictBody = `Version A retains +${Math.abs(clarityDelta)} pts higher focal concentration than Version B.`;
    } else if (loadDelta <= -3) {
      verdictHeading = 'Version B Reduces Cognitive Friction';
      verdictBody = `Version B lowers visual clutter and cognitive load by ${Math.abs(loadDelta)} pts at similar clarity.`;
    } else if (loadDelta >= 3) {
      verdictHeading = 'Version B Adds Cognitive Load';
      verdictBody = `Version B increases overall cognitive load by +${loadDelta} pts compared to baseline Version A.`;
    }

    return {
      a,
      b,
      clarityDelta,
      loadDelta,
      colorDelta,
      shapeDelta,
      textDelta,
      fixDelta,
      verdictHeading,
      verdictBody,
    };
  }, [slotAData, slotBData]);

  // Matched AOI comparison rows (by label, sorted by max attention share)
  const aoiComparisonRows = useMemo(() => {
    const aoisA = slotAData?.aois || [];
    const aoisB = slotBData?.aois || [];
    if (aoisA.length === 0 && aoisB.length === 0) return [];

    const byKey = new Map<string, { label: string; shareA: number | null; shareB: number | null }>();
    aoisA.forEach((a) => {
      const key = a.label.trim().toLowerCase();
      byKey.set(key, { label: a.label, shareA: a.shareOfAttention, shareB: null });
    });
    aoisB.forEach((b) => {
      const key = b.label.trim().toLowerCase();
      const existing = byKey.get(key);
      if (existing) {
        existing.shareB = b.shareOfAttention;
      } else {
        byKey.set(key, { label: b.label, shareA: null, shareB: b.shareOfAttention });
      }
    });

    return Array.from(byKey.values())
      .sort((x, y) => Math.max(y.shareA ?? 0, y.shareB ?? 0) - Math.max(x.shareA ?? 0, x.shareB ?? 0))
      .slice(0, 6);
  }, [slotAData, slotBData]);

  // Export Comparison Side-by-Side PNG Composite
  const handleExportSideBySidePng = () => {
    if (!slotAData || !slotBData || !metricsComparison) return;
    const renderSlot = (slot: HydratedSlotData) => {
      const rgba = renderAttentionHeatmapRGBA(
        slot.baseRgba,
        slot.analysis.saliencyMap,
        slot.width,
        slot.height,
        {
          mode: renderMode,
          colormap,
          opacity,
          threshold: renderMode === 'fog_of_war' ? 0.32 : 0.12,
          darkenBase: 0.36,
          showContours,
        }
      );
      const off = document.createElement('canvas');
      off.width = slot.width;
      off.height = slot.height;
      const ctx = off.getContext('2d');
      if (ctx) {
        ctx.putImageData(new ImageData(new Uint8ClampedArray(rgba), slot.width, slot.height), 0, 0);
        drawOverlaysOnCanvas(ctx, slot.analysis, slot.aois, showScanpath, showAois);
      }
      return off;
    };

    const offA = renderSlot(slotAData);
    const offB = renderSlot(slotBData);
    const targetH = Math.min(900, Math.max(slotAData.height, slotBData.height));
    const wA = Math.round((slotAData.width / slotAData.height) * targetH);
    const wB = Math.round((slotBData.width / slotBData.height) * targetH);
    const pad = 28;
    const headerH = 68;
    const footerH = 56;
    const totalW = wA + wB + pad * 3;
    const totalH = headerH + targetH + footerH + pad;

    const out = document.createElement('canvas');
    out.width = totalW;
    out.height = totalH;
    const ctx = out.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#0c0f14';
    ctx.fillRect(0, 0, totalW, totalH);

    // Header labels
    ctx.fillStyle = '#f8fafc';
    ctx.font = '600 18px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(`A · ${candidateA?.label || 'Version A'}`, pad, 32);
    ctx.fillStyle = '#34d399';
    ctx.fillText(`B · ${candidateB?.label || 'Version B'}`, pad * 2 + wA, 32);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '500 13px "JetBrains Mono", monospace';
    ctx.fillText(
      `Clarity ${slotAData.analysis.clarityScore}% · Cognitive Load ${slotAData.analysis.cognitiveLoadScore}%`,
      pad,
      54
    );
    ctx.fillText(
      `Clarity ${slotBData.analysis.clarityScore}% (${metricsComparison.clarityDelta >= 0 ? '+' : ''}${metricsComparison.clarityDelta}) · Cognitive Load ${slotBData.analysis.cognitiveLoadScore}% (${metricsComparison.loadDelta >= 0 ? '+' : ''}${metricsComparison.loadDelta})`,
      pad * 2 + wA,
      54
    );

    ctx.drawImage(offA, pad, headerH, wA, targetH);
    ctx.drawImage(offB, pad * 2 + wA, headerH, wB, targetH);

    // Footer verdict
    ctx.fillStyle = '#e2e8f0';
    ctx.font = '600 14px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(metricsComparison.verdictHeading, pad, headerH + targetH + 34);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '400 12px "JetBrains Mono", monospace';
    if (spatialDiff) {
      const summary = `Spatial r = ${spatialDiff.correlation} · +${spatialDiff.gainAreaPct}% gained · -${spatialDiff.lossAreaPct}% reduced`;
      const m = ctx.measureText(summary);
      ctx.fillText(summary, totalW - pad - m.width, headerH + targetH + 34);
    }

    const link = document.createElement('a');
    link.download = `attentix-compare-${Date.now()}.png`;
    link.href = out.toDataURL('image/png');
    link.click();
    toast.success('Exported Side-by-Side Comparison PNG');
  };

  // Export Spatial Difference Map PNG
  const handleExportDiffPng = () => {
    if (!slotAData || !slotBData || !spatialDiff) return;
    const w = spatialDiff.width;
    const h = spatialDiff.height;
    const baseCanvas = document.createElement('canvas');
    baseCanvas.width = w;
    baseCanvas.height = h;
    const bCtx = baseCanvas.getContext('2d');
    if (!bCtx) return;
    bCtx.drawImage(slotBData.image, 0, 0, w, h);
    const subRgba = new Uint8ClampedArray(bCtx.getImageData(0, 0, w, h).data);
    const diffRgba = renderAttentionDiffRGBA(subRgba, spatialDiff.diffMap, w, h, {
      opacity: Math.max(0.45, opacity),
      threshold: diffThreshold,
      darkenBase: 0.48,
    });

    const out = document.createElement('canvas');
    out.width = w;
    out.height = h;
    const ctx = out.getContext('2d');
    if (!ctx) return;
    ctx.putImageData(new ImageData(new Uint8ClampedArray(diffRgba), w, h), 0, 0);

    const link = document.createElement('a');
    link.download = `attentix-diff-map-${Date.now()}.png`;
    link.href = out.toDataURL('image/png');
    link.click();
    toast.success('Exported Spatial Difference Map PNG');
  };

  // Export Metrics Delta CSV
  const handleExportDeltaCsv = () => {
    if (!metricsComparison) return;
    const { a, b } = metricsComparison;
    const rows: (string | number)[][] = [
      ['Metric', `Version A (${candidateA?.label || 'A'})`, `Version B (${candidateB?.label || 'B'})`, 'Delta (B - A)'],
      ['Clarity Score (%)', a.clarityScore, b.clarityScore, metricsComparison.clarityDelta],
      ['Cognitive Load (%)', a.cognitiveLoadScore, b.cognitiveLoadScore, metricsComparison.loadDelta],
      ['Color & Chroma Load (%)', a.colorLoadScore ?? 0, b.colorLoadScore ?? 0, metricsComparison.colorDelta],
      ['Shape & Contours Load (%)', a.shapeLoadScore ?? 0, b.shapeLoadScore ?? 0, metricsComparison.shapeDelta],
      ['Text & Typography Load (%)', a.textLoadScore ?? 0, b.textLoadScore ?? 0, metricsComparison.textDelta],
      ['Predicted Fixations', a.fixations.length, b.fixations.length, metricsComparison.fixDelta],
    ];
    if (spatialDiff) {
      rows.push(['Spatial Correlation (r)', '', '', spatialDiff.correlation]);
      rows.push(['Attention Gained Area (%)', '', '', spatialDiff.gainAreaPct]);
      rows.push(['Attention Reduced Area (%)', '', '', -spatialDiff.lossAreaPct]);
      rows.push(['Mean Pixel Shift (%)', '', '', Number((spatialDiff.meanAbsShift * 100).toFixed(2))]);
    }
    if (a.quantiles && b.quantiles) {
      (['p50', 'p75', 'p90', 'p95', 'p99'] as const).forEach((q) => {
        const qa = Number((a.quantiles![q] * 100).toFixed(2));
        const qb = Number((b.quantiles![q] * 100).toFixed(2));
        rows.push([`Saliency ${q} (%)`, qa, qb, Number((qb - qa).toFixed(2))]);
      });
    }

    const csv = rows
      .map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `attentix-comparison-${Date.now()}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    toast.success('Downloaded Comparison Metrics CSV');
  };

  // Reusable Candidate Selector dropdown
  const renderSlotSelect = (slot: 'A' | 'B', value: string, onChange: (val: string) => void) => {
    const liveItems = candidates.filter((c) => c.group === 'live');
    const activeSnapItems = candidates.filter((c) => c.group === 'active_snapshots');
    const otherSnapItems = candidates.filter((c) => c.group === 'other_snapshots');
    const projectItems = candidates.filter((c) => c.group === 'projects');
    const customItems = candidates.filter((c) => c.group === 'custom');

    return (
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger className="h-8 text-xs flex-1 min-w-0 max-w-[260px] bg-background">
          <SelectValue placeholder={`Select Version ${slot}...`} />
        </SelectTrigger>
        <SelectContent className="max-w-[320px]">
          {liveItems.length > 0 && (
            <SelectGroup>
              <SelectLabel>Current Studio</SelectLabel>
              {liveItems.map((c) => (
                <SelectItem key={c.id} value={c.id} className="text-xs">
                  {c.label}
                </SelectItem>
              ))}
            </SelectGroup>
          )}
          {activeSnapItems.length > 0 && (
            <SelectGroup>
              <SelectLabel>Saved Snapshots</SelectLabel>
              {activeSnapItems.map((c) => (
                <SelectItem key={c.id} value={c.id} className="text-xs">
                  {c.label}
                </SelectItem>
              ))}
            </SelectGroup>
          )}
          {otherSnapItems.length > 0 && (
            <SelectGroup>
              <SelectLabel>Other Project Snapshots</SelectLabel>
              {otherSnapItems.map((c) => (
                <SelectItem key={c.id} value={c.id} className="text-xs">
                  {c.label}
                </SelectItem>
              ))}
            </SelectGroup>
          )}
          {projectItems.length > 0 && (
            <SelectGroup>
              <SelectLabel>Workspace Projects</SelectLabel>
              {projectItems.map((c) => (
                <SelectItem key={c.id} value={c.id} className="text-xs">
                  {c.label}
                </SelectItem>
              ))}
            </SelectGroup>
          )}
          {customItems.length > 0 && (
            <SelectGroup>
              <SelectLabel>Uploaded / Benchmarks</SelectLabel>
              {customItems.map((c) => (
                <SelectItem key={c.id} value={c.id} className="text-xs">
                  {c.label}
                </SelectItem>
              ))}
            </SelectGroup>
          )}
        </SelectContent>
      </Select>
    );
  };

  return (
    <div className="flex flex-col h-full w-full overflow-hidden bg-background">
      {/* Hidden File Inputs for Ad-Hoc Slot Uploads */}
      <input
        ref={uploadARef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => handleUploadIntoSlot('A', e)}
      />
      <input
        ref={uploadBRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => handleUploadIntoSlot('B', e)}
      />

      {/* Compare Mode Top Toolbar */}
      <div className="border-b border-border bg-card px-3 lg:px-4 py-2 flex items-center justify-between gap-3 overflow-x-auto no-scrollbar shrink-0 select-none">
        {/* Left: Layout Mode + Render Mode */}
        <div className="flex items-center gap-2 shrink-0">
          <div className="inline-flex items-center rounded-md bg-muted p-0.5 border border-border/60">
            {(
              [
                { id: 'side_by_side', label: 'Side-by-Side', icon: Columns2 },
                { id: 'diff_map', label: 'Difference Map', icon: Diff },
                { id: 'curtain', label: 'Swipe Curtain', icon: SlidersHorizontal },
              ] as const
            ).map((m) => {
              const Icon = m.icon;
              const active = layoutMode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setLayoutMode(m.id)}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors',
                    active
                      ? 'bg-background text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{m.label}</span>
                </button>
              );
            })}
          </div>

          {layoutMode !== 'diff_map' && (
            <>
              <Separator orientation="vertical" className="h-5 hidden sm:block" />
              <div className="hidden sm:inline-flex items-center rounded-md bg-muted p-0.5 border border-border/60">
                {(
                  [
                    { id: 'heatmap', label: 'Heatmap' },
                    { id: 'fog_of_war', label: 'Fog' },
                    { id: 'original', label: 'Original' },
                  ] as const
                ).map((rm) => (
                  <button
                    key={rm.id}
                    type="button"
                    onClick={() => setRenderMode(rm.id)}
                    className={cn(
                      'rounded px-2 py-1 text-xs font-medium whitespace-nowrap transition-colors',
                      renderMode === rm.id
                        ? 'bg-background text-foreground shadow-sm'
                        : 'text-muted-foreground hover:text-foreground'
                    )}
                  >
                    {rm.label}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>

        {/* Center: Colormap, Opacity, Sensitivity, Overlays (Desktop XL+) */}
        <div className="hidden xl:flex items-center gap-3 shrink-0">
          {layoutMode !== 'diff_map' && renderMode === 'heatmap' && (
            <Select value={colormap} onValueChange={(v) => setColormap(v as ColormapTheme)}>
              <SelectTrigger className="h-7 w-[114px] text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {COMPARE_COLORMAPS.map((cm) => (
                  <SelectItem key={cm.id} value={cm.id}>
                    <span className="flex items-center gap-2">
                      <span
                        className="h-2.5 w-3.5 rounded-sm shrink-0"
                        style={{ background: cm.swatch }}
                      />
                      <span>{cm.label}</span>
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}

          <div className="flex items-center gap-2 w-32">
            <span className="text-[11px] text-muted-foreground shrink-0">Opacity</span>
            <Slider
              value={[Math.round(opacity * 100)]}
              min={15}
              max={100}
              step={5}
              onValueChange={([v]) => setOpacity(v / 100)}
            />
          </div>

          {layoutMode === 'diff_map' && (
            <div className="flex items-center gap-2 w-36">
              <span className="text-[11px] text-muted-foreground shrink-0">Threshold</span>
              <Slider
                value={[Math.round(diffThreshold * 100)]}
                min={2}
                max={25}
                step={1}
                onValueChange={([v]) => setDiffThreshold(v / 100)}
              />
              <span className="text-[11px] font-mono tabular-nums text-muted-foreground w-7 text-right">
                {Math.round(diffThreshold * 100)}%
              </span>
            </div>
          )}

          {layoutMode !== 'diff_map' && (
            <div className="flex items-center gap-1">
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    type="button"
                    variant={showScanpath ? 'secondary' : 'ghost'}
                    size="sm"
                    className="h-7 px-2 text-xs gap-1"
                    onClick={() => setShowScanpath((v) => !v)}
                  >
                    <Footprints className="h-3.5 w-3.5" />
                    <span>Gaze</span>
                  </Button>
                </TooltipTrigger>
                <TooltipContent>Toggle predicted scanpath overlay</TooltipContent>
              </Tooltip>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    type="button"
                    variant={showAois ? 'secondary' : 'ghost'}
                    size="sm"
                    className="h-7 px-2 text-xs gap-1"
                    onClick={() => setShowAois((v) => !v)}
                  >
                    <Square className="h-3.5 w-3.5" />
                    <span>AOIs</span>
                  </Button>
                </TooltipTrigger>
                <TooltipContent>Toggle Areas of Interest boxes</TooltipContent>
              </Tooltip>
              <Button
                type="button"
                variant={showContours ? 'secondary' : 'ghost'}
                size="sm"
                className="h-7 px-2 text-xs"
                onClick={() => setShowContours((v) => !v)}
              >
                Contours
              </Button>
            </div>
          )}
        </div>

        {/* Right: Mobile Display Popover, Sync Lock, Swap, Zoom, Export, Snapshot, Metrics Toggle */}
        <div className="flex items-center gap-1.5 shrink-0">
          {/* Tablet & Mobile Display Options Popover */}
          <Popover>
            <PopoverTrigger asChild>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="xl:hidden h-7 px-2 text-xs gap-1"
                title="Display & overlay options"
              >
                <Sliders className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Display</span>
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-72 p-3.5 space-y-4">
              {layoutMode !== 'diff_map' && (
                <div className="space-y-1.5">
                  <Label className="text-[11px] text-muted-foreground">Render Mode</Label>
                  <div className="grid grid-cols-3 gap-1 rounded-md bg-muted p-0.5">
                    {(
                      [
                        { id: 'heatmap', label: 'Heatmap' },
                        { id: 'fog_of_war', label: 'Fog' },
                        { id: 'original', label: 'Original' },
                      ] as const
                    ).map((rm) => (
                      <button
                        key={rm.id}
                        type="button"
                        onClick={() => setRenderMode(rm.id)}
                        className={cn(
                          'rounded py-1.5 text-xs font-medium transition-colors',
                          renderMode === rm.id
                            ? 'bg-background text-foreground shadow-sm'
                            : 'text-muted-foreground'
                        )}
                      >
                        {rm.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {layoutMode !== 'diff_map' && renderMode === 'heatmap' && (
                <div className="space-y-1.5">
                  <Label className="text-[11px] text-muted-foreground">Colormap</Label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {COMPARE_COLORMAPS.map((cm) => (
                      <button
                        key={cm.id}
                        type="button"
                        onClick={() => setColormap(cm.id)}
                        className={cn(
                          'flex flex-col gap-1 rounded-md border p-2 text-left transition-colors',
                          colormap === cm.id
                            ? 'border-primary bg-primary/10 text-foreground'
                            : 'border-border bg-background text-muted-foreground'
                        )}
                      >
                        <span className="text-[11px] font-medium">{cm.label}</span>
                        <span className="h-1.5 w-full rounded-full" style={{ background: cm.swatch }} />
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <Label className="text-[11px] text-muted-foreground">Overlay Opacity</Label>
                  <span className="font-mono text-[11px] tabular-nums">{Math.round(opacity * 100)}%</span>
                </div>
                <Slider
                  value={[Math.round(opacity * 100)]}
                  min={15}
                  max={100}
                  step={5}
                  onValueChange={([v]) => setOpacity(v / 100)}
                />
              </div>

              {layoutMode === 'diff_map' ? (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <Label className="text-[11px] text-muted-foreground">Shift Threshold</Label>
                    <span className="font-mono text-[11px] tabular-nums">
                      {Math.round(diffThreshold * 100)}%
                    </span>
                  </div>
                  <Slider
                    value={[Math.round(diffThreshold * 100)]}
                    min={2}
                    max={25}
                    step={1}
                    onValueChange={([v]) => setDiffThreshold(v / 100)}
                  />
                </div>
              ) : (
                <div className="space-y-2 pt-1 border-t border-border">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="cmp-gaze" className="text-xs">Gaze Scanpath</Label>
                    <Switch id="cmp-gaze" checked={showScanpath} onCheckedChange={setShowScanpath} />
                  </div>
                  <div className="flex items-center justify-between">
                    <Label htmlFor="cmp-aoi" className="text-xs">AOI Boxes</Label>
                    <Switch id="cmp-aoi" checked={showAois} onCheckedChange={setShowAois} />
                  </div>
                  <div className="flex items-center justify-between">
                    <Label htmlFor="cmp-contours" className="text-xs">Contours</Label>
                    <Switch id="cmp-contours" checked={showContours} onCheckedChange={setShowContours} />
                  </div>
                </div>
              )}
            </PopoverContent>
          </Popover>

          {layoutMode === 'side_by_side' && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant={syncViewport ? 'secondary' : 'ghost'}
                  size="sm"
                  className="h-7 px-2 text-xs gap-1"
                  onClick={() => setSyncViewport((v) => !v)}
                >
                  {syncViewport ? <Link2 className="h-3.5 w-3.5 text-primary" /> : <Link2Off className="h-3.5 w-3.5" />}
                  <span className="hidden md:inline">Sync</span>
                </Button>
              </TooltipTrigger>
              <TooltipContent>Synchronize pan, zoom & probe between A and B</TooltipContent>
            </Tooltip>
          )}

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 px-2 text-xs gap-1"
                onClick={handleSwapSlots}
                disabled={!slotAId || !slotBId}
              >
                <ArrowLeftRight className="h-3.5 w-3.5" />
                <span className="hidden md:inline">Swap</span>
              </Button>
            </TooltipTrigger>
            <TooltipContent>Swap Version A and Version B (S)</TooltipContent>
          </Tooltip>

          {layoutMode === 'side_by_side' && (
            <div className="hidden md:inline-flex items-center rounded-md border border-border bg-background">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-7 w-7 rounded-none"
                onClick={() => applyZoom(-0.2)}
                title="Zoom out"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </Button>
              <span className="px-1.5 font-mono text-[11px] tabular-nums text-muted-foreground">
                {Math.round(zoomA * 100)}%
              </span>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-7 w-7 rounded-none"
                onClick={() => applyZoom(0.2)}
                title="Zoom in"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-7 w-7 rounded-none border-l border-border"
                onClick={resetView}
                title="Reset zoom & pan (R)"
              >
                <Maximize2 className="h-3 w-3" />
              </Button>
            </div>
          )}

          {onSaveCurrentSnapshot && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 px-2 text-xs gap-1 hidden sm:inline-flex"
                  onClick={() => {
                    onSaveCurrentSnapshot();
                    toast.success('Saved current studio state as snapshot');
                  }}
                >
                  <Bookmark className="h-3.5 w-3.5" />
                  <span className="hidden lg:inline">Snapshot</span>
                </Button>
              </TooltipTrigger>
              <TooltipContent>Save active studio view as a snapshot</TooltipContent>
            </Tooltip>
          )}

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                size="sm"
                className="h-7 px-2.5 text-xs gap-1 font-medium"
                disabled={!slotAData || !slotBData}
              >
                <Download className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Export</span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              <DropdownMenuLabel>Export Comparison</DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={handleExportSideBySidePng}>
                <ImageIcon className="h-3.5 w-3.5 mr-2" />
                Side-by-Side PNG
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={handleExportDiffPng}>
                <Diff className="h-3.5 w-3.5 mr-2" />
                Difference Map PNG
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={handleExportDeltaCsv}>
                <FileSpreadsheet className="h-3.5 w-3.5 mr-2" />
                Metrics Delta CSV
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="hidden lg:inline-flex h-7 w-7 text-muted-foreground hover:text-foreground"
            onClick={() => setShowMetricsRail((v) => !v)}
            title={showMetricsRail ? 'Hide metrics panel' : 'Show metrics panel'}
          >
            {showMetricsRail ? (
              <PanelRightClose className="h-4 w-4" />
            ) : (
              <PanelRightOpen className="h-4 w-4" />
            )}
          </Button>
        </div>
      </div>

      {/* Main Compare Stage + Delta Metrics Rail */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-y-auto lg:overflow-hidden">
        {/* Left/Center Visual Comparison Workspace */}
        <div className="flex-1 min-w-0 min-h-[420px] lg:min-h-0 flex flex-col overflow-hidden relative">
          {/* Unified Slot Picker Bar when in Difference Map or Swipe Curtain modes */}
          {layoutMode !== 'side_by_side' && (
            <div className="px-3 lg:px-4 py-2 border-b border-border bg-card/60 flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <span className="text-xs font-mono font-semibold text-muted-foreground shrink-0">A</span>
                {renderSlotSelect('A', slotAId, setSlotAId)}
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 shrink-0"
                  onClick={() => uploadARef.current?.click()}
                  title="Upload custom Version A"
                >
                  <Upload className="h-3.5 w-3.5" />
                </Button>
              </div>
              <span className="text-xs text-muted-foreground hidden sm:inline">vs</span>
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <span className="text-xs font-mono font-semibold text-primary shrink-0">B</span>
                {renderSlotSelect('B', slotBId, setSlotBId)}
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 shrink-0"
                  onClick={() => uploadBRef.current?.click()}
                  title="Upload custom Version B"
                >
                  <Upload className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          )}

          {/* MODE 1: SIDE-BY-SIDE SPLIT SCREEN */}
          {layoutMode === 'side_by_side' && (
            <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-border overflow-hidden">
              {/* PANE A (BASELINE) */}
              <div className="flex flex-col min-h-[300px] lg:min-h-0 overflow-hidden bg-muted/20">
                <div className="h-11 px-3 border-b border-border bg-card flex items-center justify-between gap-2 shrink-0">
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <span className="text-xs font-mono font-semibold text-muted-foreground shrink-0">
                      A
                    </span>
                    {renderSlotSelect('A', slotAId, setSlotAId)}
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 shrink-0 text-muted-foreground hover:text-foreground"
                          onClick={() => uploadARef.current?.click()}
                        >
                          <Upload className="h-3.5 w-3.5" />
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent>Upload custom Version A image</TooltipContent>
                    </Tooltip>
                  </div>

                  {slotAData && (
                    <div className="hidden sm:flex items-center gap-1.5 text-[11px] font-mono tabular-nums text-muted-foreground shrink-0">
                      <span>Clarity {slotAData.analysis.clarityScore}%</span>
                      <span aria-hidden="true">·</span>
                      <span>Load {slotAData.analysis.cognitiveLoadScore}%</span>
                    </div>
                  )}
                </div>

                <div
                  className={cn(
                    'flex-1 relative overflow-hidden flex items-center justify-center p-3 select-none cursor-grab active:cursor-grabbing transition-colors',
                    dragOverSlot === 'A' && 'ring-2 ring-inset ring-primary/80 bg-primary/5'
                  )}
                  onPointerDown={(e) => handlePanePointerDown('A', e)}
                  onPointerMove={(e) => handlePanePointerMove('A', canvasARef.current, e)}
                  onPointerUp={(e) => handlePanePointerUp(e)}
                  onPointerCancel={(e) => handlePanePointerUp(e)}
                  onPointerLeave={() => {
                    handlePanePointerUp();
                    setProbe(null);
                  }}
                  onWheel={(e) => handlePaneWheel('A', e)}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOverSlot('A');
                  }}
                  onDragLeave={() => setDragOverSlot((cur) => (cur === 'A' ? null : cur))}
                  onDrop={(e) => handlePaneDrop('A', e)}
                >
                  {dragOverSlot === 'A' && (
                    <div className="pointer-events-none absolute inset-3 z-20 rounded-lg border-2 border-dashed border-primary bg-background/80 backdrop-blur-sm flex items-center justify-center text-xs font-medium text-primary">
                      Drop image to load as Version A
                    </div>
                  )}
                  {loadingA ? (
                    <div className="flex flex-col items-center gap-2 text-xs text-muted-foreground">
                      <Loader2 className="h-5 w-5 animate-spin text-primary" />
                      <span>Computing Version A heatmap...</span>
                    </div>
                  ) : slotAData ? (
                    <div
                      className="relative inline-flex items-center justify-center max-w-full max-h-full"
                      style={{
                        transform: `translate(${panA.x}px, ${panA.y}px) scale(${zoomA})`,
                        transformOrigin: 'center center',
                      }}
                    >
                      <canvas
                        ref={canvasARef}
                        className="max-w-full max-h-[calc(100dvh-230px)] w-auto h-auto rounded border border-border/80 shadow-sm"
                      />
                      {probe && (
                        <div
                          className="pointer-events-none absolute w-5 h-5 -ml-2.5 -mt-2.5 rounded-full border-2 border-white shadow-[0_0_0_1px_rgba(0,0,0,0.7)]"
                          style={{ left: `${probe.nx * 100}%`, top: `${probe.ny * 100}%` }}
                        />
                      )}
                    </div>
                  ) : (
                    <div className="text-center space-y-2.5 max-w-xs px-4">
                      <p className="text-xs font-medium text-foreground">Select Baseline (Version A)</p>
                      <p className="text-xs text-muted-foreground">
                        Choose a saved snapshot, project, or upload an image to set as Version A.
                      </p>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-8 text-xs gap-1.5"
                        onClick={() => uploadARef.current?.click()}
                      >
                        <Upload className="h-3.5 w-3.5" />
                        <span>Upload Version A</span>
                      </Button>
                    </div>
                  )}
                </div>
              </div>

              {/* PANE B (VARIANT) */}
              <div className="flex flex-col min-h-[300px] lg:min-h-0 overflow-hidden bg-muted/20">
                <div className="h-11 px-3 border-b border-border bg-card flex items-center justify-between gap-2 shrink-0">
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <span className="text-xs font-mono font-semibold text-primary shrink-0">
                      B
                    </span>
                    {renderSlotSelect('B', slotBId, setSlotBId)}
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 shrink-0 text-muted-foreground hover:text-foreground"
                          onClick={() => uploadBRef.current?.click()}
                        >
                          <Upload className="h-3.5 w-3.5" />
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent>Upload custom Version B image</TooltipContent>
                    </Tooltip>
                  </div>

                  {slotBData && (
                    <div className="hidden sm:flex items-center gap-1.5 text-[11px] font-mono tabular-nums text-muted-foreground shrink-0">
                      <span>Clarity {slotBData.analysis.clarityScore}%</span>
                      <span aria-hidden="true">·</span>
                      <span>Load {slotBData.analysis.cognitiveLoadScore}%</span>
                    </div>
                  )}
                </div>

                <div
                  className={cn(
                    'flex-1 relative overflow-hidden flex items-center justify-center p-3 select-none cursor-grab active:cursor-grabbing transition-colors',
                    dragOverSlot === 'B' && 'ring-2 ring-inset ring-primary/80 bg-primary/5'
                  )}
                  onPointerDown={(e) => handlePanePointerDown('B', e)}
                  onPointerMove={(e) => handlePanePointerMove('B', canvasBRef.current, e)}
                  onPointerUp={(e) => handlePanePointerUp(e)}
                  onPointerCancel={(e) => handlePanePointerUp(e)}
                  onPointerLeave={() => {
                    handlePanePointerUp();
                    setProbe(null);
                  }}
                  onWheel={(e) => handlePaneWheel('B', e)}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOverSlot('B');
                  }}
                  onDragLeave={() => setDragOverSlot((cur) => (cur === 'B' ? null : cur))}
                  onDrop={(e) => handlePaneDrop('B', e)}
                >
                  {dragOverSlot === 'B' && (
                    <div className="pointer-events-none absolute inset-3 z-20 rounded-lg border-2 border-dashed border-primary bg-background/80 backdrop-blur-sm flex items-center justify-center text-xs font-medium text-primary">
                      Drop image to load as Version B
                    </div>
                  )}
                  {loadingB ? (
                    <div className="flex flex-col items-center gap-2 text-xs text-muted-foreground">
                      <Loader2 className="h-5 w-5 animate-spin text-primary" />
                      <span>Computing Version B heatmap...</span>
                    </div>
                  ) : slotBData ? (
                    <div
                      className="relative inline-flex items-center justify-center max-w-full max-h-full"
                      style={{
                        transform: `translate(${panB.x}px, ${panB.y}px) scale(${zoomB})`,
                        transformOrigin: 'center center',
                      }}
                    >
                      <canvas
                        ref={canvasBRef}
                        className="max-w-full max-h-[calc(100dvh-230px)] w-auto h-auto rounded border border-border/80 shadow-sm"
                      />
                      {probe && (
                        <div
                          className="pointer-events-none absolute w-5 h-5 -ml-2.5 -mt-2.5 rounded-full border-2 border-emerald-400 shadow-[0_0_0_1px_rgba(0,0,0,0.7)]"
                          style={{ left: `${probe.nx * 100}%`, top: `${probe.ny * 100}%` }}
                        />
                      )}
                    </div>
                  ) : (
                    <div className="text-center space-y-3 max-w-xs px-4">
                      <p className="text-xs font-semibold text-foreground">
                        Choose Version B to Compare
                      </p>
                      <p className="text-xs text-muted-foreground leading-relaxed">
                        Upload a second design iteration, pick another saved snapshot above, or compare against a benchmark.
                      </p>
                      <div className="flex flex-wrap items-center justify-center gap-2">
                        <Button
                          type="button"
                          size="sm"
                          className="h-8 text-xs gap-1.5"
                          onClick={() => uploadBRef.current?.click()}
                        >
                          <Upload className="h-3.5 w-3.5" />
                          <span>Upload Variant B</span>
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-8 text-xs gap-1.5"
                          onClick={() =>
                            handleLoadBenchmarkIntoB(
                              PROCEDURAL_STUDIO_SAMPLES[1]?.id || PROCEDURAL_STUDIO_SAMPLES[0].id
                            )
                          }
                        >
                          <Sparkles className="h-3.5 w-3.5 text-primary" />
                          <span>Try Benchmark</span>
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* MODE 2: SPATIAL DIFFERENCE MAP (B - A) */}
          {layoutMode === 'diff_map' && (
            <div className="flex-1 min-h-0 flex flex-col bg-muted/20 overflow-hidden">
              <div className="px-4 py-2 border-b border-border bg-card/80 flex flex-wrap items-center justify-between gap-2 text-[11px] shrink-0">
                <div className="flex items-center gap-4">
                  <span className="inline-flex items-center gap-1.5 text-foreground">
                    <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500 inline-block" />
                    <span>Gained in B (+Δ)</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-foreground">
                    <span className="h-2.5 w-2.5 rounded-sm bg-rose-500 inline-block" />
                    <span>Lost from A (−Δ)</span>
                  </span>
                </div>
                {spatialDiff && (
                  <div className="font-mono tabular-nums text-muted-foreground">
                    r = {spatialDiff.correlation} · +{spatialDiff.gainAreaPct}% area gained · −
                    {spatialDiff.lossAreaPct}% area lost
                  </div>
                )}
              </div>

              <div className="flex-1 relative flex items-center justify-center p-4 overflow-hidden">
                {loadingA || loadingB ? (
                  <div className="flex flex-col items-center gap-2 text-xs text-muted-foreground">
                    <Loader2 className="h-5 w-5 animate-spin text-primary" />
                    <span>Computing spatial attention difference tensor...</span>
                  </div>
                ) : slotAData && slotBData && spatialDiff ? (
                  <div className="relative inline-flex items-center justify-center max-w-full max-h-full">
                    <canvas
                      ref={diffCanvasRef}
                      onPointerMove={(e) => handlePanePointerMove('A', diffCanvasRef.current, e)}
                      onPointerLeave={() => setProbe(null)}
                      className="max-w-full max-h-[calc(100dvh-260px)] w-auto h-auto rounded border border-border shadow-sm cursor-crosshair"
                    />
                    {probe && (
                      <div
                        className="pointer-events-none absolute w-5 h-5 -ml-2.5 -mt-2.5 rounded-full border-2 border-white shadow-[0_0_0_1px_rgba(0,0,0,0.8)]"
                        style={{ left: `${probe.nx * 100}%`, top: `${probe.ny * 100}%` }}
                      />
                    )}
                  </div>
                ) : (
                  <div className="text-center space-y-2 max-w-xs">
                    <p className="text-xs font-medium text-foreground">
                      Select both Version A and Version B
                    </p>
                    <p className="text-xs text-muted-foreground">
                      The spatial difference map highlights where Version B gained or lost viewer attention compared to Version A.
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* MODE 3: INTERACTIVE SWIPE CURTAIN */}
          {layoutMode === 'curtain' && (
            <div className="flex-1 min-h-0 flex flex-col bg-muted/20 overflow-hidden">
              <div className="flex-1 relative flex items-center justify-center p-4 overflow-hidden select-none">
                {loadingA || loadingB ? (
                  <div className="flex flex-col items-center gap-2 text-xs text-muted-foreground">
                    <Loader2 className="h-5 w-5 animate-spin text-primary" />
                    <span>Compositing swipe curtain...</span>
                  </div>
                ) : slotAData && slotBData ? (
                  <div
                    className="relative inline-flex items-center justify-center max-w-full max-h-full cursor-ew-resize touch-none"
                    onPointerDown={(e) => {
                      draggingCurtainRef.current = true;
                      try {
                        e.currentTarget.setPointerCapture(e.pointerId);
                      } catch {}
                      const rect = e.currentTarget.getBoundingClientRect();
                      const next = (e.clientX - rect.left) / rect.width;
                      setCurtainPos(Math.max(0.02, Math.min(0.98, next)));
                    }}
                    onPointerMove={(e) => {
                      if (!draggingCurtainRef.current) return;
                      const rect = e.currentTarget.getBoundingClientRect();
                      const next = (e.clientX - rect.left) / rect.width;
                      setCurtainPos(Math.max(0.02, Math.min(0.98, next)));
                    }}
                    onPointerUp={(e) => {
                      draggingCurtainRef.current = false;
                      try {
                        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                          e.currentTarget.releasePointerCapture(e.pointerId);
                        }
                      } catch {}
                    }}
                    onPointerCancel={() => {
                      draggingCurtainRef.current = false;
                    }}
                  >
                    <canvas
                      ref={curtainCanvasRef}
                      className="max-w-full max-h-[calc(100dvh-250px)] w-auto h-auto rounded border border-border shadow-sm"
                    />
                    {/* Curtain labels */}
                    <span className="pointer-events-none absolute top-2.5 left-2.5 rounded bg-background/85 backdrop-blur-sm border border-border px-2 py-0.5 text-[11px] font-mono text-foreground">
                      A · {slotAData.analysis.clarityScore}%
                    </span>
                    <span className="pointer-events-none absolute top-2.5 right-2.5 rounded bg-background/85 backdrop-blur-sm border border-border px-2 py-0.5 text-[11px] font-mono text-primary">
                      B · {slotBData.analysis.clarityScore}%
                    </span>
                    {/* Draggable Handle */}
                    <div
                      className="pointer-events-none absolute top-1/2 -translate-y-1/2 -translate-x-1/2 h-9 w-9 rounded-full bg-background border border-border shadow-md flex items-center justify-center text-foreground"
                      style={{ left: `${curtainPos * 100}%` }}
                    >
                      <ArrowLeftRight className="h-4 w-4" />
                    </div>
                  </div>
                ) : (
                  <div className="text-center space-y-2 max-w-xs">
                    <p className="text-xs font-medium text-foreground">
                      Select both Version A and Version B
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Drag the curtain across both heatmaps to compare alignment and focal shifts pixel-by-pixel.
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Synchronized Probe Floating HUD */}
          {probeReadout && (probeReadout.valA !== null || probeReadout.valB !== null) && (
            <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 z-20 rounded-md border border-border bg-card/95 backdrop-blur-sm px-3 py-1.5 shadow-sm flex items-center gap-3 text-xs font-mono tabular-nums">
              <span className="text-muted-foreground">
                A <strong className="text-foreground">{probeReadout.valA ?? '—'}%</strong>
              </span>
              <span className="text-muted-foreground">
                B <strong className="text-foreground">{probeReadout.valB ?? '—'}%</strong>
              </span>
              {probeReadout.delta !== null && (
                <span
                  className={cn(
                    'font-semibold',
                    probeReadout.delta > 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : probeReadout.delta < 0
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-muted-foreground'
                  )}
                >
                  Δ {probeReadout.delta > 0 ? `+${probeReadout.delta}` : probeReadout.delta}%
                </span>
              )}
            </div>
          )}
        </div>

        {/* Right / Bottom Cognitive Load & Heatmap Distribution Delta Panel */}
        {showMetricsRail && (
          <aside className="w-full lg:w-[356px] shrink-0 border-t lg:border-t-0 lg:border-l border-border bg-card flex flex-col lg:h-full lg:overflow-y-auto">
            <div className="px-4 py-3.5 border-b border-border flex items-center justify-between">
              <h2 className="text-xs font-semibold text-foreground">Comparison Diagnostics</h2>
              <span className="text-[11px] font-mono text-muted-foreground">B vs A</span>
            </div>

            {!metricsComparison ? (
              <div className="p-6 text-center space-y-2">
                <p className="text-xs font-medium text-foreground">Waiting for two versions</p>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Select or upload both Version A and Version B to visualize cognitive load deltas and heatmap distribution shifts.
                </p>
              </div>
            ) : (
              <div className="p-4 space-y-5">
                {/* Objective Verdict */}
                <div className="space-y-1">
                  <div className="text-xs font-semibold text-foreground">
                    {metricsComparison.verdictHeading}
                  </div>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    {metricsComparison.verdictBody}
                  </p>
                </div>

                <Separator />

                {/* Head-to-Head Primary KPIs */}
                <div className="space-y-3">
                  <div className="grid grid-cols-4 text-[11px] text-muted-foreground font-medium">
                    <span className="col-span-1">Metric</span>
                    <span className="text-right font-mono">A</span>
                    <span className="text-right font-mono">B</span>
                    <span className="text-right font-mono">Delta</span>
                  </div>

                  {/* Clarity Row */}
                  <div className="grid grid-cols-4 items-center text-xs">
                    <span className="font-medium text-foreground">Clarity</span>
                    <span className="text-right font-mono tabular-nums text-muted-foreground">
                      {metricsComparison.a.clarityScore}%
                    </span>
                    <span className="text-right font-mono tabular-nums font-semibold text-foreground">
                      {metricsComparison.b.clarityScore}%
                    </span>
                    <div className="text-right">
                      <DeltaPillText delta={metricsComparison.clarityDelta} higherIsBetter />
                    </div>
                  </div>

                  {/* Cognitive Load Row */}
                  <div className="grid grid-cols-4 items-center text-xs">
                    <span className="font-medium text-foreground">Cog. Load</span>
                    <span className="text-right font-mono tabular-nums text-muted-foreground">
                      {metricsComparison.a.cognitiveLoadScore}%
                    </span>
                    <span className="text-right font-mono tabular-nums font-semibold text-foreground">
                      {metricsComparison.b.cognitiveLoadScore}%
                    </span>
                    <div className="text-right">
                      <DeltaPillText delta={metricsComparison.loadDelta} higherIsBetter={false} />
                    </div>
                  </div>
                </div>

                <Separator />

                {/* Tri-Factor Cognitive Load Comparison Bars */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-foreground">Cognitive Load Breakdown</span>
                    <span className="text-[11px] text-muted-foreground">Lower is calmer</span>
                  </div>

                  {[
                    {
                      label: 'Color & Chroma',
                      valA: metricsComparison.a.colorLoadScore ?? 0,
                      valB: metricsComparison.b.colorLoadScore ?? 0,
                      delta: metricsComparison.colorDelta,
                      barClass: 'bg-amber-500',
                    },
                    {
                      label: 'Shape & Contours',
                      valA: metricsComparison.a.shapeLoadScore ?? 0,
                      valB: metricsComparison.b.shapeLoadScore ?? 0,
                      delta: metricsComparison.shapeDelta,
                      barClass: 'bg-sky-500',
                    },
                    {
                      label: 'Text & Typography',
                      valA: metricsComparison.a.textLoadScore ?? 0,
                      valB: metricsComparison.b.textLoadScore ?? 0,
                      delta: metricsComparison.textDelta,
                      barClass: 'bg-rose-500',
                    },
                  ].map((factor) => (
                    <div key={factor.label} className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-muted-foreground">{factor.label}</span>
                        <DeltaPillText delta={factor.delta} higherIsBetter={false} />
                      </div>

                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="w-4 text-[10px] font-mono text-muted-foreground">A</span>
                          <Progress
                            value={factor.valA}
                            className="h-1.5 flex-1"
                            indicatorClassName="bg-muted-foreground/55"
                          />
                          <span className="w-8 text-right text-[11px] font-mono tabular-nums text-muted-foreground">
                            {factor.valA}%
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="w-4 text-[10px] font-mono text-primary font-semibold">B</span>
                          <Progress
                            value={factor.valB}
                            className="h-1.5 flex-1"
                            indicatorClassName={factor.barClass}
                          />
                          <span className="w-8 text-right text-[11px] font-mono tabular-nums font-medium text-foreground">
                            {factor.valB}%
                          </span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                <Separator />

                {/* Heatmap Distribution & Spatial Shift */}
                {spatialDiff && (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-medium text-foreground">Heatmap Distribution</h3>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-6 px-2 text-[11px] text-primary hover:text-primary"
                        onClick={() =>
                          setLayoutMode(layoutMode === 'diff_map' ? 'side_by_side' : 'diff_map')
                        }
                      >
                        {layoutMode === 'diff_map' ? 'View Split' : 'Inspect Diff Map'}
                      </Button>
                    </div>

                    <dl className="divide-y divide-border/60 rounded-lg border border-border bg-background text-xs">
                      <div className="flex items-center justify-between px-3 py-2">
                        <dt className="text-muted-foreground">Spatial Correlation (r)</dt>
                        <dd className="font-mono tabular-nums font-semibold text-foreground">
                          {spatialDiff.correlation}
                        </dd>
                      </div>
                      <div className="flex items-center justify-between px-3 py-2">
                        <dt className="text-muted-foreground">Attention Gained Area (B)</dt>
                        <dd className="font-mono tabular-nums text-emerald-600 dark:text-emerald-400 font-medium">
                          +{spatialDiff.gainAreaPct}%
                        </dd>
                      </div>
                      <div className="flex items-center justify-between px-3 py-2">
                        <dt className="text-muted-foreground">Attention Reduced Area</dt>
                        <dd className="font-mono tabular-nums text-rose-600 dark:text-rose-400 font-medium">
                          −{spatialDiff.lossAreaPct}%
                        </dd>
                      </div>
                      <div className="flex items-center justify-between px-3 py-2">
                        <dt className="text-muted-foreground">Mean Pixel Shift</dt>
                        <dd className="font-mono tabular-nums text-foreground">
                          {(spatialDiff.meanAbsShift * 100).toFixed(1)}%
                        </dd>
                      </div>
                      <div className="flex items-center justify-between px-3 py-2">
                        <dt className="text-muted-foreground">Fixation Count</dt>
                        <dd className="font-mono tabular-nums text-foreground">
                          {metricsComparison.a.fixations.length} →{' '}
                          {metricsComparison.b.fixations.length}
                        </dd>
                      </div>
                    </dl>
                  </div>
                )}

                {/* Quantile Distribution Shift */}
                {metricsComparison.a.quantiles && metricsComparison.b.quantiles && (
                  <>
                    <Separator />
                    <div className="space-y-2">
                      <h3 className="text-xs font-medium text-foreground">
                        Saliency Quantile Shift
                      </h3>
                      <div className="rounded-lg border border-border bg-background overflow-hidden">
                        <div className="grid grid-cols-4 px-3 py-1.5 border-b border-border/70 bg-muted/40 text-[10px] font-medium text-muted-foreground">
                          <span>Percentile</span>
                          <span className="text-right font-mono">A</span>
                          <span className="text-right font-mono">B</span>
                          <span className="text-right font-mono">Δ</span>
                        </div>
                        {(
                          [
                            ['p50', metricsComparison.a.quantiles.p50, metricsComparison.b.quantiles.p50],
                            ['p75', metricsComparison.a.quantiles.p75, metricsComparison.b.quantiles.p75],
                            ['p90', metricsComparison.a.quantiles.p90, metricsComparison.b.quantiles.p90],
                            ['p95', metricsComparison.a.quantiles.p95, metricsComparison.b.quantiles.p95],
                            ['p99', metricsComparison.a.quantiles.p99, metricsComparison.b.quantiles.p99],
                          ] as const
                        ).map(([label, qA, qB]) => {
                          const d = Number(((qB - qA) * 100).toFixed(1));
                          return (
                            <div
                              key={label}
                              className="grid grid-cols-4 px-3 py-1.5 text-[11px] font-mono tabular-nums border-b last:border-b-0 border-border/50"
                            >
                              <span className="text-muted-foreground">{label}</span>
                              <span className="text-right text-muted-foreground">
                                {(qA * 100).toFixed(1)}%
                              </span>
                              <span className="text-right text-foreground font-medium">
                                {(qB * 100).toFixed(1)}%
                              </span>
                              <span
                                className={cn(
                                  'text-right',
                                  d > 0
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : d < 0
                                    ? 'text-rose-600 dark:text-rose-400'
                                    : 'text-muted-foreground'
                                )}
                              >
                                {d > 0 ? `+${d}%` : `${d}%`}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </>
                )}

                {/* AOI Attention Share Comparison (when either version defines AOIs) */}
                {aoiComparisonRows.length > 0 && (
                  <>
                    <Separator />
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <h3 className="text-xs font-medium text-foreground">AOI Attention Share</h3>
                        <span className="text-[10px] text-muted-foreground">Matched by label</span>
                      </div>
                      <div className="rounded-lg border border-border bg-background overflow-hidden">
                        <div className="grid grid-cols-12 px-3 py-1.5 border-b border-border/70 bg-muted/40 text-[10px] font-medium text-muted-foreground">
                          <span className="col-span-5">Region</span>
                          <span className="col-span-2 text-right font-mono">A</span>
                          <span className="col-span-2 text-right font-mono">B</span>
                          <span className="col-span-3 text-right font-mono">Δ</span>
                        </div>
                        {aoiComparisonRows.map((row) => {
                          const delta =
                            row.shareA !== null && row.shareB !== null
                              ? Number((row.shareB - row.shareA).toFixed(1))
                              : null;
                          return (
                            <div
                              key={row.label}
                              className="grid grid-cols-12 items-center px-3 py-1.5 text-[11px] border-b last:border-b-0 border-border/50"
                            >
                              <span className="col-span-5 truncate text-foreground font-medium pr-1">
                                {row.label}
                              </span>
                              <span className="col-span-2 text-right font-mono tabular-nums text-muted-foreground">
                                {row.shareA !== null ? `${row.shareA}%` : '—'}
                              </span>
                              <span className="col-span-2 text-right font-mono tabular-nums text-foreground font-medium">
                                {row.shareB !== null ? `${row.shareB}%` : '—'}
                              </span>
                              <span
                                className={cn(
                                  'col-span-3 text-right font-mono tabular-nums',
                                  delta === null
                                    ? 'text-muted-foreground'
                                    : delta > 0
                                    ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                                    : delta < 0
                                    ? 'text-rose-600 dark:text-rose-400 font-medium'
                                    : 'text-muted-foreground'
                                )}
                              >
                                {delta === null ? '—' : delta > 0 ? `+${delta}%` : `${delta}%`}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </>
                )}

                {/* Subtle Keyboard Shortcuts Legend (Desktop) */}
                <div className="hidden lg:flex flex-wrap items-center gap-x-3 gap-y-1 pt-2 border-t border-border/60 text-[10px] text-muted-foreground font-mono">
                  <span>1/2/3 Modes</span>
                  <span>S Swap</span>
                  <span>R Reset</span>
                  {layoutMode === 'curtain' && <span>←/→ Nudge</span>}
                </div>
              </div>
            )}
          </aside>
        )}
      </div>
    </div>
  );
};
