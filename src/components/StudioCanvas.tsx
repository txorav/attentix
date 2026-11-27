import React, { useRef, useState, useEffect, useCallback } from 'react';
import {
  AOIRegion,
  ColormapTheme,
  LayerInspectorId,
  SaliencyTensorResult,
  VisualMode,
} from '@/types/studio';
import { renderAttentionHeatmapRGBA } from '@/engine/saliency-core';
import { calculateAOIMetrics } from '@/engine/aoi-calculator';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import {
  Maximize2,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  MousePointer,
  Square,
  Hand,
  Trash2,
  Footprints,
  Layers,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';

interface StudioCanvasProps {
  imageElement: HTMLImageElement | null;
  analysisResult: SaliencyTensorResult | null;
  visualMode: VisualMode;
  activeLayer?: LayerInspectorId;
  onChangeActiveLayer?: (layer: LayerInspectorId) => void;
  colormapTheme: ColormapTheme;
  heatmapOpacity: number;
  fogThreshold: number;
  splitPosition: number;
  scrubberTimeSec: number;
  aois: AOIRegion[];
  onUpdateAOIs: (aois: AOIRegion[]) => void;
  selectedAoiId: string | null;
  onSelectAoi: (id: string | null) => void;
  secondaryImageElement?: HTMLImageElement | null;
  showContours?: boolean;
  darkenBase?: number;
  onChangeVisualMode?: (mode: VisualMode) => void;
  showScanpathOverlay?: boolean;
  onToggleScanpathOverlay?: (show: boolean) => void;
  showAoiOverlay?: boolean;
  onToggleAoiOverlay?: (show: boolean) => void;
}

type CanvasTool = 'select' | 'draw_aoi' | 'pan';

export const StudioCanvas: React.FC<StudioCanvasProps> = ({
  imageElement,
  analysisResult,
  visualMode = 'heatmap',
  activeLayer = 'none',
  colormapTheme = 'turbo',
  heatmapOpacity = 0.8,
  fogThreshold = 0.35,
  splitPosition = 0.5,
  scrubberTimeSec = 5.0,
  aois,
  onUpdateAOIs,
  selectedAoiId,
  onSelectAoi,
  secondaryImageElement,
  showContours = true,
  darkenBase = 0.38,
  showScanpathOverlay: propShowScanpathOverlay,
  onToggleScanpathOverlay,
  showAoiOverlay: propShowAoiOverlay,
  onToggleAoiOverlay,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // Viewport transforms
  const [zoom, setZoom] = useState(1.0);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [activeTool, setActiveTool] = useState<CanvasTool>('select');

  // Local fallbacks for overlay visibility
  const [localShowScanpath, setLocalShowScanpath] = useState<boolean>(true);
  const [localShowAoi, setLocalShowAoi] = useState<boolean>(true);

  const showScanpathOverlay = propShowScanpathOverlay ?? localShowScanpath;
  const showAoiOverlay = propShowAoiOverlay ?? localShowAoi;

  const handleToggleScanpath = (val: boolean) => {
    if (onToggleScanpathOverlay) onToggleScanpathOverlay(val);
    else setLocalShowScanpath(val);
  };

  const handleToggleAoi = (val: boolean) => {
    if (onToggleAoiOverlay) onToggleAoiOverlay(val);
    else setLocalShowAoi(val);
  };

  // Multi-touch pinch-to-zoom tracking
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchStartRef = useRef<{ dist: number; zoom: number } | null>(null);

  // Dragging & Interaction states
  const [isPanning, setIsPanning] = useState(false);
  const [panStart, setPanStart] = useState({ x: 0, y: 0 });

  const [drawingBox, setDrawingBox] = useState<{
    startX: number;
    startY: number;
    currentX: number;
    currentY: number;
  } | null>(null);

  const [draggingAoi, setDraggingAoi] = useState<{
    id: string;
    offsetX: number;
    offsetY: number;
  } | null>(null);

  // Cursor Inspection HUD
  const [cursorPos, setCursorPos] = useState<{
    x: number;
    y: number;
    attentionPct: number;
  } | null>(null);

  // Fit to screen helper
  const handleFitToScreen = useCallback(() => {
    if (!containerRef.current || !imageElement) return;
    const rect = containerRef.current.getBoundingClientRect();
    const isSmall = rect.width < 640;
    const paddingX = isSmall ? 24 : 56;
    const paddingY = isSmall ? 96 : 72;
    const availW = Math.max(120, rect.width - paddingX);
    const availH = Math.max(120, rect.height - paddingY);

    const scale = Math.min(availW / imageElement.naturalWidth, availH / imageElement.naturalHeight, 1.0);
    setZoom(Number(Math.max(0.18, scale).toFixed(2)));
    setPan({ x: 0, y: 0 });
  }, [imageElement]);

  useEffect(() => {
    if (imageElement) {
      handleFitToScreen();
    }
  }, [imageElement, handleFitToScreen]);

  // Refit smoothly when viewport resizes significantly (e.g. mobile orientation change)
  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    let lastW = el.clientWidth;
    const observer = new ResizeObserver(() => {
      if (Math.abs(el.clientWidth - lastW) > 80) {
        lastW = el.clientWidth;
        handleFitToScreen();
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [handleFitToScreen]);

  // Main Render Pass: Direct Pixel Compositing into HTML5 Canvas
  useEffect(() => {
    if (!canvasRef.current || !imageElement) return;
    const canvas = canvasRef.current;
    const width = imageElement.naturalWidth || imageElement.width;
    const height = imageElement.naturalHeight || imageElement.height;

    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (analysisResult) {
      const tempCanvas = document.createElement('canvas');
      tempCanvas.width = width;
      tempCanvas.height = height;
      const tempCtx = tempCanvas.getContext('2d');
      if (!tempCtx) return;
      tempCtx.drawImage(imageElement, 0, 0, width, height);
      const baseImageData = tempCtx.getImageData(0, 0, width, height);
      const baseRgba = new Uint8ClampedArray(baseImageData.data);

      let activeMap = analysisResult.saliencyMap;
      let activeMode: 'heatmap' | 'fog_of_war' | 'clutter' | 'heatmap_only' | 'original' = 'heatmap';
      const activeStructure = analysisResult.structureMap;

      if (activeLayer === 'learned' && analysisResult.learnedMap) {
        activeMap = analysisResult.learnedMap;
      } else if (activeLayer === 'contrast' && analysisResult.contrastMap) {
        activeMap = analysisResult.contrastMap;
      } else if (activeLayer === 'saturation' && analysisResult.saturationMap) {
        activeMap = analysisResult.saturationMap;
      } else if (activeLayer === 'rarity' && analysisResult.uniquenessMap) {
        activeMap = analysisResult.uniquenessMap;
      } else if (activeLayer === 'cluster' && analysisResult.clusterMap) {
        activeMap = analysisResult.clusterMap;
      } else if (activeLayer === 'text' && analysisResult.textMap) {
        activeMap = analysisResult.textMap;
      } else if (activeLayer === 'shape' && analysisResult.shapeMap) {
        activeMap = analysisResult.shapeMap;
      } else if (activeLayer === 'faces' && analysisResult.facesMap) {
        activeMap = analysisResult.facesMap;
      } else if (visualMode === 'clutter') {
        activeMode = 'clutter';
      } else if (visualMode === 'fog_of_war') {
        activeMode = 'fog_of_war';
      } else if (visualMode === 'original') {
        activeMode = 'original';
      }

      const compositedRgba = renderAttentionHeatmapRGBA(
        baseRgba,
        activeMap,
        analysisResult.width,
        analysisResult.height,
        {
          mode: activeMode,
          colormap: colormapTheme,
          opacity: heatmapOpacity,
          threshold: visualMode === 'fog_of_war' ? fogThreshold : 0.12,
          darkenBase: darkenBase ?? 0.38,
          showContours: showContours ?? true,
          structureMap: activeStructure,
        }
      );

      const imageData = new ImageData(
        new Uint8ClampedArray(compositedRgba),
        analysisResult.width,
        analysisResult.height
      );
      ctx.putImageData(imageData, 0, 0);

      // Split A/B comparison wipe
      if (visualMode === 'split_ab') {
        const splitX = Math.round(width * splitPosition);
        ctx.save();
        ctx.beginPath();
        ctx.rect(splitX, 0, width - splitX, height);
        ctx.clip();
        ctx.drawImage(secondaryImageElement || imageElement, 0, 0, width, height);
        ctx.restore();

        ctx.strokeStyle = '#10b981';
        ctx.lineWidth = Math.max(2, Math.round(width * 0.002));
        ctx.beginPath();
        ctx.moveTo(splitX, 0);
        ctx.lineTo(splitX, height);
        ctx.stroke();

        ctx.fillStyle = '#10b981';
        ctx.beginPath();
        ctx.arc(splitX, height / 2, Math.max(7, Math.round(width * 0.008)), 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      ctx.clearRect(0, 0, width, height);
      ctx.drawImage(imageElement, 0, 0, width, height);
    }
  }, [
    imageElement,
    analysisResult,
    visualMode,
    activeLayer,
    colormapTheme,
    heatmapOpacity,
    fogThreshold,
    splitPosition,
    secondaryImageElement,
    darkenBase,
    showContours,
  ]);

  // Mouse wheel zoom
  const handleWheel = (e: React.WheelEvent) => {
    const zoomFactor = e.deltaY < 0 ? 1.12 : 0.88;
    setZoom((prev) => Math.max(0.2, Math.min(4.0, Number((prev * zoomFactor).toFixed(2)))));
  };

  // Convert client viewport coordinates to image pixel space
  const clientToImageCoords = (clientX: number, clientY: number) => {
    if (!canvasRef.current) return { x: 0, y: 0 };
    const rect = canvasRef.current.getBoundingClientRect();
    const scaleX = canvasRef.current.width / rect.width;
    const scaleY = canvasRef.current.height / rect.height;

    const x = Math.round((clientX - rect.left) * scaleX);
    const y = Math.round((clientY - rect.top) * scaleY);
    return {
      x: Math.max(0, Math.min(canvasRef.current.width, x)),
      y: Math.max(0, Math.min(canvasRef.current.height, y)),
    };
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    // Ignore clicks originating on floating UI toolbars
    if ((e.target as HTMLElement).closest('[data-canvas-ui="true"]')) return;

    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    // Two-finger pinch gesture on touch devices
    if (activePointersRef.current.size === 2) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      pinchStartRef.current = { dist, zoom };
      setDrawingBox(null);
      setDraggingAoi(null);
      setIsPanning(false);
      return;
    }

    // Middle-click or pan tool initiates viewport pan
    if (e.button === 1 || activeTool === 'pan') {
      setIsPanning(true);
      setPanStart({ x: e.clientX - pan.x, y: e.clientY - pan.y });
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      return;
    }

    if (e.button !== 0 && e.pointerType === 'mouse') return;

    const imgCoord = clientToImageCoords(e.clientX, e.clientY);

    if (activeTool === 'draw_aoi') {
      setDrawingBox({
        startX: imgCoord.x,
        startY: imgCoord.y,
        currentX: imgCoord.x,
        currentY: imgCoord.y,
      });
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      return;
    }

    // Check if tapped/clicked inside existing AOI
    const clickedAoi = [...aois]
      .reverse()
      .find(
        (a) =>
          imgCoord.x >= a.x &&
          imgCoord.x <= a.x + a.width &&
          imgCoord.y >= a.y &&
          imgCoord.y <= a.y + a.height
      );

    if (clickedAoi) {
      onSelectAoi(clickedAoi.id);
      setDraggingAoi({
        id: clickedAoi.id,
        offsetX: imgCoord.x - clickedAoi.x,
        offsetY: imgCoord.y - clickedAoi.y,
      });
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } else {
      onSelectAoi(null);
      // On touchscreens, dragging empty canvas in Select mode smoothly pans!
      if (e.pointerType === 'touch') {
        setIsPanning(true);
        setPanStart({ x: e.clientX - pan.x, y: e.clientY - pan.y });
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      }
    }
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (activePointersRef.current.has(e.pointerId)) {
      activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    // Handle active pinch-to-zoom
    if (activePointersRef.current.size === 2 && pinchStartRef.current) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      if (pinchStartRef.current.dist > 10) {
        const nextZoom = pinchStartRef.current.zoom * (dist / pinchStartRef.current.dist);
        setZoom(Math.max(0.2, Math.min(4.0, Number(nextZoom.toFixed(2)))));
      }
      return;
    }

    if (isPanning) {
      setPan({ x: e.clientX - panStart.x, y: e.clientY - panStart.y });
      return;
    }

    const imgCoord = clientToImageCoords(e.clientX, e.clientY);

    if (
      analysisResult &&
      imgCoord.x >= 0 &&
      imgCoord.x < analysisResult.width &&
      imgCoord.y >= 0 &&
      imgCoord.y < analysisResult.height
    ) {
      const idx = imgCoord.y * analysisResult.width + imgCoord.x;
      const att = Number(((analysisResult.saliencyMap[idx] || 0) * 100).toFixed(1));
      setCursorPos({ x: imgCoord.x, y: imgCoord.y, attentionPct: att });
    }

    if (drawingBox) {
      setDrawingBox((prev) => (prev ? { ...prev, currentX: imgCoord.x, currentY: imgCoord.y } : null));
      return;
    }

    if (draggingAoi && analysisResult) {
      const targetAoi = aois.find((a) => a.id === draggingAoi.id);
      if (targetAoi) {
        const newX = Math.max(0, Math.min(analysisResult.width - targetAoi.width, imgCoord.x - draggingAoi.offsetX));
        const newY = Math.max(0, Math.min(analysisResult.height - targetAoi.height, imgCoord.y - draggingAoi.offsetY));

        const metrics = calculateAOIMetrics(
          { ...targetAoi, x: newX, y: newY },
          analysisResult.saliencyMap,
          analysisResult.width,
          analysisResult.height,
          analysisResult.fixations
        );

        onUpdateAOIs(
          aois.map((a) =>
            a.id === draggingAoi.id
              ? {
                  ...a,
                  x: newX,
                  y: newY,
                  shareOfAttention: metrics.shareOfAttention,
                  noticeability: metrics.noticeability,
                  ttffMs: metrics.ttffMs,
                }
              : a
          )
        );
      }
    }
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    activePointersRef.current.delete(e.pointerId);
    if (activePointersRef.current.size < 2) {
      pinchStartRef.current = null;
    }

    if (isPanning) {
      setIsPanning(false);
      try {
        (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
      } catch {}
      return;
    }

    if (drawingBox && analysisResult) {
      const x = Math.min(drawingBox.startX, drawingBox.currentX);
      const y = Math.min(drawingBox.startY, drawingBox.currentY);
      const w = Math.abs(drawingBox.currentX - drawingBox.startX);
      const h = Math.abs(drawingBox.currentY - drawingBox.startY);

      if (w > 12 && h > 12) {
        const metrics = calculateAOIMetrics(
          { x, y, width: w, height: h },
          analysisResult.saliencyMap,
          analysisResult.width,
          analysisResult.height,
          analysisResult.fixations
        );

        const newAoi: AOIRegion = {
          id: `aoi_custom_${Date.now()}`,
          label: `Target ${aois.length + 1}`,
          x,
          y,
          width: w,
          height: h,
          color: '#10b981',
          shareOfAttention: metrics.shareOfAttention,
          noticeability: metrics.noticeability,
          ttffMs: metrics.ttffMs,
          semanticTag: 'Custom',
        };

        onUpdateAOIs([...aois, newAoi]);
        onSelectAoi(newAoi.id);
        setActiveTool('select');
        toast.success(`Added "${newAoi.label}" (${metrics.shareOfAttention}% attention)`);
      }

      setDrawingBox(null);
      try {
        (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
      } catch {}
      return;
    }

    if (draggingAoi) {
      setDraggingAoi(null);
      try {
        (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
      } catch {}
    }
  };

  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      if ((e.key === 'Backspace' || e.key === 'Delete') && selectedAoiId) {
        onUpdateAOIs(aois.filter((a) => a.id !== selectedAoiId));
        onSelectAoi(null);
      } else if (e.key === 'Escape') {
        onSelectAoi(null);
        setDrawingBox(null);
        setActiveTool('select');
      } else if (e.key === 'v' || e.key === 'V') {
        setActiveTool('select');
      } else if (e.key === 'a' || e.key === 'A') {
        setActiveTool('draw_aoi');
      } else if (e.key === 'h' || e.key === 'H') {
        setActiveTool('pan');
      } else if (e.key === '0') {
        handleFitToScreen();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedAoiId, aois, onUpdateAOIs, onSelectAoi, handleFitToScreen]);

  const selectedAoi = aois.find((a) => a.id === selectedAoiId);

  const colorbarGradient =
    colormapTheme === 'turbo'
      ? 'linear-gradient(to right, #30123b, #28bceb, #a4fc3c, #fb7e21, #7a0403)'
      : colormapTheme === 'inferno'
      ? 'linear-gradient(to right, #0a0723, #84206b, #e55c30, #fcffa4)'
      : colormapTheme === 'viridis'
      ? 'linear-gradient(to right, #440154, #31688e, #35b779, #fde725)'
      : 'linear-gradient(to right, #002080 0%, #00b4ff 22%, #00e676 45%, #ffe600 68%, #ff5a00 86%, #ff0f0f 96%, #fff5dc 100%)';

  return (
    <div
      ref={containerRef}
      className="relative flex-1 w-full h-full bg-background overflow-hidden select-none touch-none flex items-center justify-center"
      onWheel={handleWheel}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      style={{
        cursor:
          isPanning || activeTool === 'pan'
            ? 'grabbing'
            : activeTool === 'draw_aoi'
            ? 'crosshair'
            : 'default',
      }}
    >
      {/* Subtle architectural dot grid backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-[0.07] dark:opacity-[0.09]"
        style={{
          backgroundImage: 'radial-gradient(currentColor 1px, transparent 1px)',
          backgroundSize: '20px 20px',
        }}
      />

      {/* Viewport Canvas Layer */}
      <div
        className="relative will-change-transform"
        style={{
          transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
          transformOrigin: 'center center',
        }}
      >
        <canvas
          id="attentix-viewport-canvas"
          ref={canvasRef}
          className="block shadow-2xl rounded-sm border border-border"
        />

        {/* SVG Interactive Overlays (Scanpath + AOIs) */}
        {imageElement && (
          <svg
            className="absolute inset-0 w-full h-full pointer-events-none"
            viewBox={`0 0 ${imageElement.naturalWidth} ${imageElement.naturalHeight}`}
          >
            {/* 1. Gaze Scanpath Overlay */}
            {(showScanpathOverlay || visualMode === 'scanpath') &&
              analysisResult &&
              analysisResult.fixations &&
              analysisResult.fixations.length > 0 &&
              (() => {
                const maxTime =
                  scrubberTimeSec !== undefined ? scrubberTimeSec * 1000 : Infinity;
                const activeFixations = analysisResult.fixations.filter((f) => f.ttffMs <= maxTime);
                return (
                  <g className="scanpath-layer" aria-label="Predicted Saccadic Scanpath">
                    {activeFixations.map((f, i) => {
                      if (i === 0) return null;
                      const prev = activeFixations[i - 1];
                      return (
                        <line
                          key={`saccade-${i}`}
                          x1={prev.x}
                          y1={prev.y}
                          x2={f.x}
                          y2={f.y}
                          stroke="#10b981"
                          strokeWidth={2.5}
                          strokeDasharray="6 3"
                          opacity={0.85}
                        />
                      );
                    })}

                    {activeFixations.map((f) => (
                      <g key={`fixation-${f.order}`} transform={`translate(${f.x}, ${f.y})`}>
                        <circle
                          r={Math.max(14, f.radius)}
                          fill="rgba(16, 185, 129, 0.14)"
                          stroke="#10b981"
                          strokeWidth={1.5}
                          strokeDasharray="4 2"
                        />
                        <circle r={12} fill="#0b0d14" stroke="#10b981" strokeWidth={2} />
                        <text
                          textAnchor="middle"
                          dy=".35em"
                          fill="#10b981"
                          fontSize={11}
                          fontWeight="bold"
                          fontFamily="monospace"
                        >
                          {f.order}
                        </text>
                      </g>
                    ))}
                  </g>
                );
              })()}

            {/* 2. Interactive AOI Bounding Boxes */}
            {showAoiOverlay &&
              aois.map((aoi) => {
                const isSelected = aoi.id === selectedAoiId;
                return (
                  <g key={aoi.id}>
                    <rect
                      x={aoi.x}
                      y={aoi.y}
                      width={aoi.width}
                      height={aoi.height}
                      fill={isSelected ? `${aoi.color}28` : `${aoi.color}12`}
                      stroke={aoi.color}
                      strokeWidth={isSelected ? 2.5 : 1.5}
                      strokeDasharray={isSelected ? 'none' : '4 2'}
                    />

                    {isSelected && (
                      <>
                        <circle cx={aoi.x} cy={aoi.y} r={4.5} fill={aoi.color} />
                        <circle cx={aoi.x + aoi.width} cy={aoi.y} r={4.5} fill={aoi.color} />
                        <circle cx={aoi.x} cy={aoi.y + aoi.height} r={4.5} fill={aoi.color} />
                        <circle cx={aoi.x + aoi.width} cy={aoi.y + aoi.height} r={4.5} fill={aoi.color} />
                      </>
                    )}

                    <g transform={`translate(${aoi.x}, ${Math.max(0, aoi.y - 24)})`}>
                      <rect
                        x={0}
                        y={0}
                        width={Math.max(120, aoi.label.length * 7.5 + 58)}
                        height={20}
                        rx={4}
                        fill="#0b0d14"
                        stroke={aoi.color}
                        strokeWidth={1}
                      />
                      <text
                        x={7}
                        y={13.5}
                        fill="#FFFFFF"
                        fontFamily="monospace"
                        fontSize={10}
                        fontWeight="600"
                      >
                        {aoi.label} · {aoi.shareOfAttention}%
                      </text>
                    </g>
                  </g>
                );
              })}

            {/* Currently Drawing Box Preview */}
            {drawingBox && (
              <rect
                x={Math.min(drawingBox.startX, drawingBox.currentX)}
                y={Math.min(drawingBox.startY, drawingBox.currentY)}
                width={Math.abs(drawingBox.currentX - drawingBox.startX)}
                height={Math.abs(drawingBox.currentY - drawingBox.startY)}
                fill="rgba(16, 185, 129, 0.2)"
                stroke="#10b981"
                strokeWidth={2}
                strokeDasharray="6 3"
              />
            )}
          </svg>
        )}
      </div>

      {/* Floating Canvas Toolbar (Touch-Friendly Shadcn Buttons) */}
      <div
        data-canvas-ui="true"
        className="absolute top-3 left-1/2 -translate-x-1/2 lg:left-4 lg:translate-x-0 z-20 flex items-center gap-1 rounded-lg border border-border bg-card/95 backdrop-blur-md p-1 shadow-lg max-w-[calc(100vw-1.5rem)] overflow-x-auto no-scrollbar"
      >
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant={activeTool === 'select' ? 'default' : 'ghost'}
              size="icon"
              className="h-9 w-9 sm:h-8 sm:w-8 shrink-0"
              onClick={() => setActiveTool('select')}
            >
              <MousePointer className="h-4 w-4" />
              <span className="sr-only">Select Tool</span>
            </Button>
          </TooltipTrigger>
          <TooltipContent>Select & Move AOIs (V)</TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant={activeTool === 'draw_aoi' ? 'default' : 'ghost'}
              size="icon"
              className="h-9 w-9 sm:h-8 sm:w-8 shrink-0"
              onClick={() => setActiveTool('draw_aoi')}
            >
              <Square className="h-4 w-4" />
              <span className="sr-only">Draw AOI Tool</span>
            </Button>
          </TooltipTrigger>
          <TooltipContent>Draw Area of Interest (A)</TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant={activeTool === 'pan' ? 'default' : 'ghost'}
              size="icon"
              className="h-9 w-9 sm:h-8 sm:w-8 shrink-0"
              onClick={() => setActiveTool('pan')}
            >
              <Hand className="h-4 w-4" />
              <span className="sr-only">Pan Tool</span>
            </Button>
          </TooltipTrigger>
          <TooltipContent>Pan Viewport (H)</TooltipContent>
        </Tooltip>

        <Separator orientation="vertical" className="h-5 mx-0.5" />

        {/* Quick Mobile Overlay Toggles */}
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant={showScanpathOverlay ? 'secondary' : 'ghost'}
              size="icon"
              className={cn(
                'h-9 w-9 sm:h-8 sm:w-8 shrink-0 lg:hidden',
                showScanpathOverlay && 'text-primary'
              )}
              onClick={() => handleToggleScanpath(!showScanpathOverlay)}
            >
              <Footprints className="h-4 w-4" />
              <span className="sr-only">Toggle Scanpath</span>
            </Button>
          </TooltipTrigger>
          <TooltipContent>Toggle Scanpath</TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant={showAoiOverlay ? 'secondary' : 'ghost'}
              size="icon"
              className={cn(
                'h-9 w-9 sm:h-8 sm:w-8 shrink-0 lg:hidden',
                showAoiOverlay && 'text-primary'
              )}
              onClick={() => handleToggleAoi(!showAoiOverlay)}
            >
              <Layers className="h-4 w-4" />
              <span className="sr-only">Toggle AOI Boxes</span>
            </Button>
          </TooltipTrigger>
          <TooltipContent>Toggle AOI Boxes</TooltipContent>
        </Tooltip>

        <Separator orientation="vertical" className="h-5 mx-0.5 lg:hidden" />

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-9 w-9 sm:h-8 sm:w-8 shrink-0"
              onClick={() => setZoom((z) => Math.min(4.0, Number((z * 1.2).toFixed(2))))}
            >
              <ZoomIn className="h-4 w-4" />
              <span className="sr-only">Zoom In</span>
            </Button>
          </TooltipTrigger>
          <TooltipContent>Zoom In</TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-9 w-9 sm:h-8 sm:w-8 shrink-0"
              onClick={() => setZoom((z) => Math.max(0.2, Number((z * 0.8).toFixed(2))))}
            >
              <ZoomOut className="h-4 w-4" />
              <span className="sr-only">Zoom Out</span>
            </Button>
          </TooltipTrigger>
          <TooltipContent>Zoom Out</TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-9 w-9 sm:h-8 sm:w-8 shrink-0"
              onClick={handleFitToScreen}
            >
              <Maximize2 className="h-4 w-4" />
              <span className="sr-only">Fit to Screen</span>
            </Button>
          </TooltipTrigger>
          <TooltipContent>Fit to Screen (0)</TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="hidden sm:inline-flex h-8 w-8 shrink-0"
              onClick={() => {
                setZoom(1.0);
                setPan({ x: 0, y: 0 });
              }}
            >
              <RotateCcw className="h-4 w-4" />
              <span className="sr-only">Reset 100%</span>
            </Button>
          </TooltipTrigger>
          <TooltipContent>Reset to 100%</TooltipContent>
        </Tooltip>

        {selectedAoi && (
          <>
            <Separator orientation="vertical" className="h-5 mx-0.5" />
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-9 w-9 sm:h-8 sm:w-8 shrink-0 text-destructive hover:text-destructive hover:bg-destructive/10"
                  onClick={() => {
                    onUpdateAOIs(aois.filter((a) => a.id !== selectedAoi.id));
                    onSelectAoi(null);
                  }}
                >
                  <Trash2 className="h-4 w-4" />
                  <span className="sr-only">Delete Selected AOI</span>
                </Button>
              </TooltipTrigger>
              <TooltipContent>Delete Selected AOI (Del)</TooltipContent>
            </Tooltip>
          </>
        )}
      </div>

      {/* Draw AOI Mode Guidance */}
      {activeTool === 'draw_aoi' && (
        <div
          data-canvas-ui="true"
          className="pointer-events-none absolute top-16 left-1/2 -translate-x-1/2 z-20 rounded-md border border-primary/40 bg-card/95 backdrop-blur-md px-3 py-1.5 text-xs font-medium text-foreground shadow-md whitespace-nowrap"
        >
          Drag across the image to measure a new Area of Interest
        </div>
      )}

      {/* Bottom Left Zoom & Pixel Telemetry HUD */}
      <div
        data-canvas-ui="true"
        className="pointer-events-none absolute bottom-3 left-3 lg:left-4 z-20 flex items-center gap-2 rounded-md border border-border bg-card/90 backdrop-blur-md px-2.5 py-1.5 text-[11px] font-mono tabular-nums text-muted-foreground shadow-sm"
      >
        <span className="text-foreground font-semibold">{Math.round(zoom * 100)}%</span>
        {cursorPos && (
          <span className="hidden sm:inline-flex items-center gap-2">
            <span aria-hidden="true">·</span>
            <span>
              {cursorPos.x}, {cursorPos.y}
            </span>
            <span aria-hidden="true">·</span>
            <span className="text-primary font-semibold">{cursorPos.attentionPct}%</span>
          </span>
        )}
      </div>

      {/* Bottom Right Percentile Colorbar Legend */}
      <div
        data-canvas-ui="true"
        className="pointer-events-none absolute bottom-3 right-3 lg:right-4 z-20 hidden sm:flex items-center gap-2 rounded-md border border-border bg-card/90 backdrop-blur-md px-3 py-1.5 text-[11px] font-mono tabular-nums text-muted-foreground shadow-sm"
      >
        <span>p50</span>
        <div
          className="w-28 h-2 rounded-full border border-border/60"
          style={{ background: colorbarGradient }}
        />
        <span className="text-foreground font-medium">p99</span>
      </div>
    </div>
  );
};
