import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  AOIRegion,
  ColormapTheme,
  DomainPreset,
  LayerInspectorId,
  ModelTier,
  SavedAnalysisSnapshot,
  ScriptDirection,
  ViewingDuration,
  SaliencyTensorResult,
  ViewportMode,
  VisualMode,
} from './types/studio';
import { executeSaliencyAnalysis } from './engine/saliency-client';
import { recalculateAllAOIs } from './engine/aoi-calculator';
import { captureWebsiteUrl } from './services/url-analyzer';
import { PROCEDURAL_STUDIO_SAMPLES } from './data/procedural-samples';
import {
  StudioProject,
  loadAllProjects,
  saveAllProjects,
  persistProject,
  removeProject,
  getActiveProjectId,
  setActiveProjectId,
  generateUniqueId,
  addAnalysisSnapshotToProject,
  removeAnalysisSnapshotFromProject,
} from './services/project-storage';
import { StudioHeader, MobileStudioSheetContent } from './components/StudioHeader';
import { StudioControlsRail } from './components/StudioControlsRail';
import { StudioCanvas } from './components/StudioCanvas';
import { InteractiveWebsiteStudio } from './components/InteractiveWebsiteStudio';
import { StudioMetricsRail } from './components/StudioMetricsRail';
import { StudioUploadModal } from './components/StudioUploadModal';
import { StudioExportModal } from './components/StudioExportModal';
import { SpecsModal } from './components/SpecsModal';
import { MobileBottomNav, MobileSheetTab } from './components/MobileBottomNav';
import { TooltipProvider } from '@/components/ui/tooltip';
import { Toaster } from '@/components/ui/sonner';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from '@/components/ui/sheet';
import { toast } from 'sonner';

function generateInsights(
  analysis: SaliencyTensorResult,
  aois: AOIRegion[]
): string[] {
  const insights: string[] = [];

  const ctaAoi = aois.find(
    (a) =>
      a.semanticTag === 'CTA' ||
      a.label.toLowerCase().includes('cta') ||
      a.label.toLowerCase().includes('button')
  );
  if (ctaAoi) {
    insights.push(
      `Primary CTA (${ctaAoi.label}) captures ${ctaAoi.shareOfAttention}% attention share (${ctaAoi.noticeability}x lift).`
    );
  } else if (aois.length > 0) {
    const topAoi = [...aois].sort((a, b) => b.shareOfAttention - a.shareOfAttention)[0];
    insights.push(`Top attention focal point: ${topAoi.label} (${topAoi.shareOfAttention}% share).`);
  }

  if (analysis.clarityScore >= 75) {
    insights.push(`Strong visual hierarchy (${analysis.clarityScore}% clarity): primary actions stand out cleanly.`);
  } else if (analysis.clarityScore >= 50) {
    insights.push(`Moderate visual hierarchy (${analysis.clarityScore}% clarity): secondary elements compete for gaze.`);
  } else {
    insights.push(`Visual clutter warning (${analysis.clarityScore}% clarity): high edge density may add friction.`);
  }

  if (analysis.cognitiveLoadScore <= 40) {
    insights.push(`Low cognitive friction (${analysis.cognitiveLoadScore}% load): clean typographic & spatial rhythm.`);
  } else {
    insights.push(`Elevated cognitive load (${analysis.cognitiveLoadScore}% load): chromatic or edge disorder detected.`);
  }

  if (analysis.fixations && analysis.fixations.length > 0) {
    const f1 = analysis.fixations[0];
    insights.push(`Initial predicted fixation lands near (${f1.x}, ${f1.y}).`);
  }

  return insights;
}

export function App() {
  // Theme State (synced to <html> class for shadcn CSS variables)
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    if (typeof window !== 'undefined') {
      const stored = window.localStorage.getItem('attentix_theme');
      if (stored === 'light' || stored === 'dark') return stored;
    }
    return 'dark';
  });

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      window.localStorage.setItem('attentix_theme', theme);
    } catch {}
  }, [theme]);

  // Projects State
  const [projects, setProjects] = useState<StudioProject[]>([]);
  const [activeProjectId, setActiveId] = useState<string | null>(null);
  const [lastSavedTime, setLastSavedTime] = useState<number | null>(null);

  // Active Project Attributes
  const [domainPreset, setDomainPreset] = useState<DomainPreset>('ui_ux');
  const [modelTier, setModelTier] = useState<ModelTier>('hybrid');
  const [scriptDirection, setScriptDirection] = useState<ScriptDirection>('ltr');
  const [viewingDuration, setViewingDuration] = useState<ViewingDuration>('3s');
  const [activeAssetTitle, setActiveAssetTitle] = useState<string>('SaaS Landing Page UI');
  const [imageElement, setImageElement] = useState<HTMLImageElement | null>(null);
  const [secondaryImageElement] = useState<HTMLImageElement | null>(null);

  // Website Live Interactive Studio State
  const [isWebsiteMode, setIsWebsiteMode] = useState<boolean>(false);
  const [activeWebsiteUrl, setActiveWebsiteUrl] = useState<string>('');
  const [activeWebsiteViewport, setActiveWebsiteViewport] = useState<ViewportMode>('desktop');

  // Analysis State
  const [analysisResult, setAnalysisResult] = useState<SaliencyTensorResult | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isCapturingUrl, setIsCapturingUrl] = useState(false);
  const activeReqIdRef = useRef<number>(0);

  // Visual Controls State
  const [visualMode, setVisualMode] = useState<VisualMode>('heatmap');
  const [activeLayer, setActiveLayer] = useState<LayerInspectorId>('none');
  const [colormapTheme, setColormapTheme] = useState<ColormapTheme>('turbo');
  const [heatmapOpacity, setHeatmapOpacity] = useState<number>(0.8);
  const [fogThreshold, setFogThreshold] = useState<number>(0.35);
  const [splitPosition, setSplitPosition] = useState<number>(0.5);
  const [scrubberTimeSec, setScrubberTimeSec] = useState<number>(5.0);
  const [showContours, setShowContours] = useState<boolean>(true);
  const [showScanpathOverlay, setShowScanpathOverlay] = useState<boolean>(true);
  const [showAoiOverlay, setShowAoiOverlay] = useState<boolean>(true);

  // Areas of Interest (AOI)
  const [aois, setAois] = useState<AOIRegion[]>([]);
  const [selectedAoiId, setSelectedAoiId] = useState<string | null>(null);

  // Mobile Bottom Sheet Navigation
  const [mobileSheet, setMobileSheet] = useState<MobileSheetTab>('none');

  // Modals
  const [isUploadOpen, setIsUploadOpen] = useState(false);
  const [isExportOpen, setIsExportOpen] = useState(false);
  const [isSpecsOpen, setIsSpecsOpen] = useState(false);

  // Persist active state into active project
  const saveCurrentProjectState = useCallback(
    (overrides: Partial<StudioProject> = {}) => {
      if (!activeProjectId) return;
      setProjects((currentProjects) => {
        const idx = currentProjects.findIndex((p) => p.id === activeProjectId);
        if (idx === -1) return currentProjects;

        const updatedProject: StudioProject = {
          ...currentProjects[idx],
          name: overrides.name ?? activeAssetTitle,
          domainPreset: overrides.domainPreset ?? domainPreset,
          modelTier: overrides.modelTier ?? modelTier,
          scriptDirection: overrides.scriptDirection ?? scriptDirection,
          viewingDuration: overrides.viewingDuration ?? viewingDuration,
          aois: overrides.aois ?? aois,
          visualMode: overrides.visualMode ?? visualMode,
          colormapTheme: overrides.colormapTheme ?? colormapTheme,
          heatmapOpacity: overrides.heatmapOpacity ?? heatmapOpacity,
          fogThreshold: overrides.fogThreshold ?? fogThreshold,
          splitPosition: overrides.splitPosition ?? splitPosition,
          scrubberTimeSec: overrides.scrubberTimeSec ?? scrubberTimeSec,
          updatedAt: Date.now(),
          ...overrides,
        };

        const updatedList = [...currentProjects];
        updatedList[idx] = updatedProject;
        saveAllProjects(updatedList);
        setLastSavedTime(Date.now());
        return updatedList;
      });
    },
    [
      activeProjectId,
      activeAssetTitle,
      domainPreset,
      modelTier,
      scriptDirection,
      viewingDuration,
      aois,
      visualMode,
      colormapTheme,
      heatmapOpacity,
      fogThreshold,
      splitPosition,
      scrubberTimeSec,
    ]
  );

  // Run saliency analysis on current image
  const triggerAnalysis = useCallback(
    async (
      img: HTMLImageElement,
      preset: DomainPreset,
      currentAois: AOIRegion[] = [],
      tier: ModelTier = modelTier,
      scriptDir: ScriptDirection = scriptDirection,
      duration: ViewingDuration = viewingDuration
    ) => {
      const reqId = ++activeReqIdRef.current;
      setIsAnalyzing(true);

      try {
        const offCanvas = document.createElement('canvas');
        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        offCanvas.width = w;
        offCanvas.height = h;

        const ctx = offCanvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) throw new Error('Failed to get 2D canvas context');

        ctx.drawImage(img, 0, 0, w, h);
        const imgData = ctx.getImageData(0, 0, w, h);

        const result = await executeSaliencyAnalysis(imgData.data, w, h, {
          domainPreset: preset,
          modelTier: tier,
          scriptDirection: scriptDir,
          viewingDuration: duration,
        });

        if (reqId === activeReqIdRef.current) {
          setAnalysisResult(result);

          if (currentAois.length > 0) {
            const updated = recalculateAllAOIs(
              currentAois,
              result.saliencyMap,
              result.width,
              result.height,
              result.fixations
            );
            setAois(updated);
          }
        }
        return result;
      } catch (err) {
        console.error('Saliency analysis failed:', err);
        toast.error('Analysis failed to compute');
        return null;
      } finally {
        if (reqId === activeReqIdRef.current) {
          setIsAnalyzing(false);
        }
      }
    },
    [modelTier, scriptDirection, viewingDuration]
  );

  // Activate a specific project
  const activateProject = useCallback(
    (project: StudioProject) => {
      setActiveId(project.id);
      setActiveProjectId(project.id);
      setActiveAssetTitle(project.name);
      setDomainPreset(project.domainPreset);
      setModelTier(project.modelTier || 'hybrid');
      setScriptDirection(project.scriptDirection || 'ltr');
      setViewingDuration(project.viewingDuration || '3s');
      setAois(project.aois || []);
      setSelectedAoiId(null);
      setVisualMode(project.visualMode || 'heatmap');
      setActiveLayer('none');
      setColormapTheme(project.colormapTheme || 'turbo');
      setHeatmapOpacity(project.heatmapOpacity ?? 0.75);
      setFogThreshold(project.fogThreshold ?? 0.35);
      setSplitPosition(project.splitPosition ?? 0.5);
      setScrubberTimeSec(project.scrubberTimeSec ?? 5.0);
      setIsWebsiteMode(Boolean(project.isWebsiteProject));
      setActiveWebsiteUrl(project.websiteUrl || '');
      setActiveWebsiteViewport(project.activeWebsiteViewport || 'desktop');

      if (project.imageDataUrl) {
        const img = new Image();
        img.onload = () => {
          setImageElement(img);
          triggerAnalysis(
            img,
            project.domainPreset,
            project.aois || [],
            project.modelTier || 'hybrid',
            project.scriptDirection || 'ltr',
            project.viewingDuration || '3s'
          );
        };
        img.src = project.imageDataUrl;
      }
    },
    [triggerAnalysis]
  );

  // Initial load from localStorage or default procedural benchmark
  useEffect(() => {
    const saved = loadAllProjects();

    if (saved.length > 0) {
      setProjects(saved);
      const activeId = getActiveProjectId();
      const target = saved.find((p) => p.id === activeId) || saved[0];
      activateProject(target);
    } else {
      const sample = PROCEDURAL_STUDIO_SAMPLES[0];
      const dataUrl = sample.generateDataUrl();
      const initialWithMetrics: AOIRegion[] = sample.initialAOIs.map((a) => ({
        ...a,
        shareOfAttention: 0,
        noticeability: 1.0,
        ttffMs: null,
      }));

      const defaultProject: StudioProject = {
        id: generateUniqueId('proj'),
        name: sample.name,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        imageDataUrl: dataUrl,
        width: sample.width,
        height: sample.height,
        domainPreset: sample.domainPreset,
        aois: initialWithMetrics,
        visualMode: 'heatmap',
        colormapTheme: 'turbo',
        heatmapOpacity: 0.75,
        fogThreshold: 0.35,
        splitPosition: 0.5,
        scrubberTimeSec: 5.0,
      };

      persistProject(defaultProject);
      setProjects([defaultProject]);
      activateProject(defaultProject);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadProceduralSample = useCallback(
    (sampleId: string) => {
      const sample =
        PROCEDURAL_STUDIO_SAMPLES.find((s) => s.id === sampleId) || PROCEDURAL_STUDIO_SAMPLES[0];

      const dataUrl = sample.generateDataUrl();
      const initialWithMetrics: AOIRegion[] = sample.initialAOIs.map((a) => ({
        ...a,
        shareOfAttention: 0,
        noticeability: 1.0,
        ttffMs: null,
      }));

      const newProj: StudioProject = {
        id: generateUniqueId('proj'),
        name: sample.name,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        imageDataUrl: dataUrl,
        width: sample.width,
        height: sample.height,
        domainPreset: sample.domainPreset,
        aois: initialWithMetrics,
        visualMode: 'heatmap',
        colormapTheme: 'turbo',
        heatmapOpacity: 0.75,
        fogThreshold: 0.35,
        splitPosition: 0.5,
        scrubberTimeSec: 5.0,
      };

      persistProject(newProj);
      setProjects((prev) => [...prev, newProj]);
      activateProject(newProj);
    },
    [activateProject]
  );

  const handleChangeDomainPreset = (preset: DomainPreset) => {
    setDomainPreset(preset);
    saveCurrentProjectState({ domainPreset: preset });
    if (imageElement) {
      triggerAnalysis(imageElement, preset, aois, modelTier, scriptDirection, viewingDuration);
    }
  };

  const handleChangeModelTier = (tier: ModelTier) => {
    setModelTier(tier);
    saveCurrentProjectState({ modelTier: tier });
    if (imageElement) {
      triggerAnalysis(imageElement, domainPreset, aois, tier, scriptDirection, viewingDuration);
    }
  };

  const handleChangeScriptDirection = (dir: ScriptDirection) => {
    setScriptDirection(dir);
    saveCurrentProjectState({ scriptDirection: dir });
    if (imageElement) {
      triggerAnalysis(imageElement, domainPreset, aois, modelTier, dir, viewingDuration);
    }
  };

  const handleChangeViewingDuration = (dur: ViewingDuration) => {
    setViewingDuration(dur);
    const durSec =
      dur === '1s'
        ? 1
        : dur === '3s'
        ? 3
        : dur === '5s'
        ? 5
        : dur === '7s'
        ? 7
        : dur === '15s'
        ? 15
        : dur === '30s'
        ? 30
        : 60;
    setScrubberTimeSec(durSec);
    saveCurrentProjectState({ viewingDuration: dur, scrubberTimeSec: durSec });
    if (imageElement) {
      triggerAnalysis(imageElement, domainPreset, aois, modelTier, scriptDirection, dur);
    }
  };

  const handleCaptureUrl = async (url: string, viewport: ViewportMode) => {
    setIsCapturingUrl(true);
    try {
      const { payload, aois: extractedAois } = await captureWebsiteUrl(url, viewport);

      const newProjId = generateUniqueId('proj');
      let title = payload.url;
      try {
        title = new URL(payload.url).hostname || payload.url;
      } catch {}

      const newProj: StudioProject = {
        id: newProjId,
        name: title,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        imageDataUrl: payload.imageBase64,
        width: payload.width,
        height: payload.height,
        domainPreset: 'ui_ux',
        aois: extractedAois,
        visualMode: 'heatmap',
        colormapTheme: 'turbo',
        heatmapOpacity: 0.75,
        fogThreshold: 0.35,
        splitPosition: 0.5,
        scrubberTimeSec: 5.0,
        isWebsiteProject: true,
        websiteUrl: payload.url,
        activeWebsiteViewport: viewport,
        savedAnalyses: [],
      };

      persistProject(newProj);
      setProjects((prev) => [...prev, newProj]);
      activateProject(newProj);
      setIsWebsiteMode(true);
      setActiveWebsiteUrl(payload.url);
      setActiveWebsiteViewport(viewport);

      const img = new Image();
      img.src = payload.imageBase64;
      await new Promise((res) => {
        img.onload = res;
      });
      setImageElement(img);

      const result = await triggerAnalysis(
        img,
        'ui_ux',
        extractedAois,
        modelTier,
        scriptDirection,
        viewingDuration
      );

      if (result) {
        const insights = generateInsights(result, extractedAois);
        const initialSnapshot: SavedAnalysisSnapshot = {
          id: generateUniqueId('snap'),
          url: payload.url,
          pageTitle: title,
          timestamp: Date.now(),
          viewport,
          clarityScore: result.clarityScore,
          cognitiveLoadScore: result.cognitiveLoadScore,
          colorLoadScore: result.colorLoadScore,
          shapeLoadScore: result.shapeLoadScore,
          textLoadScore: result.textLoadScore,
          aoiCount: extractedAois.length,
          fixationsCount: result.fixations?.length ?? 0,
          imageDataUrl: payload.imageBase64,
          analysisResult: result,
          aois: extractedAois,
          aiInsights: insights,
        };

        const updated = addAnalysisSnapshotToProject(newProjId, initialSnapshot);
        setProjects(updated);
      }
      toast.success(`Captured "${title}"`);
    } catch (err) {
      console.error('Failed to capture website URL:', err);
      toast.error('Failed to capture website URL');
    } finally {
      setIsCapturingUrl(false);
    }
  };

  const handleRepeatAnalysis = async (targetUrl?: string, targetVp?: ViewportMode) => {
    // For non-website projects, simply re-run saliency analysis on the active image
    if (!targetUrl && !activeWebsiteUrl && imageElement) {
      await triggerAnalysis(imageElement, domainPreset, aois, modelTier, scriptDirection, viewingDuration);
      toast.success('Recomputed visual attention map');
      return;
    }

    const urlToAnalyze = targetUrl || activeWebsiteUrl || activeAssetTitle;
    const vpToAnalyze = targetVp || activeWebsiteViewport || 'desktop';

    setIsAnalyzing(true);
    try {
      const { payload, aois: extractedAois } = await captureWebsiteUrl(urlToAnalyze, vpToAnalyze);

      const img = new Image();
      img.src = payload.imageBase64;
      await new Promise((res) => {
        img.onload = res;
      });
      setImageElement(img);

      const result = await triggerAnalysis(
        img,
        'ui_ux',
        extractedAois,
        modelTier,
        scriptDirection,
        viewingDuration
      );

      if (result && activeProjectId) {
        let title = payload.url;
        try {
          title = new URL(payload.url).hostname || payload.url;
        } catch {}
        const insights = generateInsights(result, extractedAois);

        const snapshot: SavedAnalysisSnapshot = {
          id: generateUniqueId('snap'),
          url: urlToAnalyze,
          pageTitle: title,
          timestamp: Date.now(),
          viewport: vpToAnalyze,
          clarityScore: result.clarityScore,
          cognitiveLoadScore: result.cognitiveLoadScore,
          colorLoadScore: result.colorLoadScore,
          shapeLoadScore: result.shapeLoadScore,
          textLoadScore: result.textLoadScore,
          aoiCount: extractedAois.length,
          fixationsCount: result.fixations?.length ?? 0,
          imageDataUrl: payload.imageBase64,
          analysisResult: result,
          aois: extractedAois,
          aiInsights: insights,
        };

        const updated = addAnalysisSnapshotToProject(activeProjectId, snapshot);
        setProjects(updated);
      }
    } catch (err) {
      console.error('Failed to repeat analysis:', err);
      toast.error('Re-analysis failed');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleSaveCurrentSnapshot = (notes?: string) => {
    if (!analysisResult || !activeProjectId) return;
    const url = activeWebsiteUrl || activeAssetTitle;
    const insights = generateInsights(analysisResult, aois);

    const snapshot: SavedAnalysisSnapshot = {
      id: generateUniqueId('snap'),
      url,
      pageTitle: activeAssetTitle,
      timestamp: Date.now(),
      viewport: activeWebsiteViewport,
      clarityScore: analysisResult.clarityScore,
      cognitiveLoadScore: analysisResult.cognitiveLoadScore,
      colorLoadScore: analysisResult.colorLoadScore,
      shapeLoadScore: analysisResult.shapeLoadScore,
      textLoadScore: analysisResult.textLoadScore,
      aoiCount: aois.length,
      fixationsCount: analysisResult.fixations?.length ?? 0,
      imageDataUrl: imageElement?.src || '',
      analysisResult,
      aois,
      aiInsights: insights,
      notes,
    };

    const updated = addAnalysisSnapshotToProject(activeProjectId, snapshot);
    setProjects(updated);
  };

  const handleRestoreSnapshot = (snapshot: SavedAnalysisSnapshot) => {
    setAnalysisResult(snapshot.analysisResult);
    setAois(snapshot.aois);
    setActiveWebsiteViewport(snapshot.viewport);
    if (snapshot.url) {
      setActiveWebsiteUrl(snapshot.url);
    }
    if (snapshot.imageDataUrl) {
      const img = new Image();
      img.onload = () => setImageElement(img);
      img.src = snapshot.imageDataUrl;
    }
  };

  const handleDeleteSnapshot = (snapshotId: string) => {
    if (!activeProjectId) return;
    const updated = removeAnalysisSnapshotFromProject(activeProjectId, snapshotId);
    setProjects(updated);
    toast.success('Deleted snapshot');
  };

  const handleLoadUserImage = (img: HTMLImageElement, filename: string) => {
    const storeCanvas = document.createElement('canvas');
    const maxDim = 1280;
    const scale = Math.min(1.0, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
    storeCanvas.width = Math.round(img.naturalWidth * scale);
    storeCanvas.height = Math.round(img.naturalHeight * scale);

    const sctx = storeCanvas.getContext('2d');
    if (sctx) {
      sctx.drawImage(img, 0, 0, storeCanvas.width, storeCanvas.height);
    }
    const dataUrl = storeCanvas.toDataURL('image/jpeg', 0.88);

    const newProj: StudioProject = {
      id: generateUniqueId('proj'),
      name: filename.replace(/\.[^/.]+$/, '') || 'Uploaded Creative',
      createdAt: Date.now(),
      updatedAt: Date.now(),
      imageDataUrl: dataUrl,
      width: img.naturalWidth,
      height: img.naturalHeight,
      domainPreset,
      aois: [],
      visualMode: 'heatmap',
      colormapTheme: 'turbo',
      heatmapOpacity: 0.75,
      fogThreshold: 0.35,
      splitPosition: 0.5,
      scrubberTimeSec: 5.0,
    };

    persistProject(newProj);
    setProjects((prev) => [...prev, newProj]);
    activateProject(newProj);
  };

  const handleUpdateAOIs = (updatedAois: AOIRegion[]) => {
    setAois(updatedAois);
    saveCurrentProjectState({ aois: updatedAois });
  };

  const handleRenameAoi = (id: string, newLabel: string) => {
    const updated = aois.map((a) => (a.id === id ? { ...a, label: newLabel } : a));
    setAois(updated);
    saveCurrentProjectState({ aois: updated });
  };

  const handleDeleteAoi = (id: string) => {
    const updated = aois.filter((a) => a.id !== id);
    setAois(updated);
    if (selectedAoiId === id) setSelectedAoiId(null);
    saveCurrentProjectState({ aois: updated });
  };

  const handleSelectProject = (id: string) => {
    const target = projects.find((p) => p.id === id);
    if (target) activateProject(target);
  };

  const handleRenameProject = (id: string, newName: string) => {
    const updatedList = projects.map((p) =>
      p.id === id ? { ...p, name: newName, updatedAt: Date.now() } : p
    );
    setProjects(updatedList);
    saveAllProjects(updatedList);
    if (activeProjectId === id) {
      setActiveAssetTitle(newName);
    }
    setLastSavedTime(Date.now());
  };

  const handleDeleteProject = (id: string) => {
    const remaining = removeProject(id);
    setProjects(remaining);
    if (activeProjectId === id && remaining.length > 0) {
      activateProject(remaining[remaining.length - 1]);
    }
  };

  const currentProject = projects.find((p) => p.id === activeProjectId) || null;

  const sharedControlsProps = {
    visualMode,
    onChangeVisualMode: (m: VisualMode) => {
      setVisualMode(m);
      saveCurrentProjectState({ visualMode: m });
    },
    activeLayer,
    onChangeActiveLayer: setActiveLayer,
    colormapTheme,
    onChangeColormapTheme: (t: ColormapTheme) => {
      setColormapTheme(t);
      saveCurrentProjectState({ colormapTheme: t });
    },
    heatmapOpacity,
    onChangeHeatmapOpacity: (o: number) => {
      setHeatmapOpacity(o);
      saveCurrentProjectState({ heatmapOpacity: o });
    },
    fogThreshold,
    onChangeFogThreshold: (f: number) => {
      setFogThreshold(f);
      saveCurrentProjectState({ fogThreshold: f });
    },
    splitPosition,
    onChangeSplitPosition: (p: number) => {
      setSplitPosition(p);
      saveCurrentProjectState({ splitPosition: p });
    },
    scrubberTimeSec,
    onChangeScrubberTimeSec: (s: number) => {
      setScrubberTimeSec(s);
      saveCurrentProjectState({ scrubberTimeSec: s });
    },
    viewingDuration,
    showScanpathOverlay,
    onToggleScanpathOverlay: setShowScanpathOverlay,
    showAoiOverlay,
    onToggleAoiOverlay: setShowAoiOverlay,
    showContours,
    onChangeShowContours: setShowContours,
    isWebsiteProject: Boolean(currentProject?.isWebsiteProject),
    isWebsiteMode,
    onToggleWebsiteMode: setIsWebsiteMode,
    onRepeatAnalysis: () => handleRepeatAnalysis(),
    isAnalyzing: isAnalyzing || isCapturingUrl,
  };

  return (
    <TooltipProvider delayDuration={250}>
      <div className="flex flex-col w-screen h-[100dvh] bg-background text-foreground overflow-hidden">
        {/* 1. Studio Top Bar */}
        <StudioHeader
          domainPreset={domainPreset}
          onChangeDomainPreset={handleChangeDomainPreset}
          modelTier={modelTier}
          onChangeModelTier={handleChangeModelTier}
          scriptDirection={scriptDirection}
          onChangeScriptDirection={handleChangeScriptDirection}
          viewingDuration={viewingDuration}
          onChangeViewingDuration={handleChangeViewingDuration}
          onSelectProceduralSample={loadProceduralSample}
          onCaptureUrl={handleCaptureUrl}
          isCapturingUrl={isCapturingUrl}
          onOpenUpload={() => setIsUploadOpen(true)}
          onOpenExport={() => setIsExportOpen(true)}
          onOpenSpecs={() => setIsSpecsOpen(true)}
          isAnalyzing={isAnalyzing}
          activeAssetTitle={activeAssetTitle}
          projects={projects}
          activeProjectId={activeProjectId}
          onSelectProject={handleSelectProject}
          onCreateProject={() => setIsUploadOpen(true)}
          onDeleteProject={handleDeleteProject}
          onRenameProject={handleRenameProject}
          lastSavedTime={lastSavedTime}
          theme={theme}
          onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
        />

        {/* 2. Desktop Controls Bar */}
        <StudioControlsRail {...sharedControlsProps} layout="bar" />

        {/* 3. Main Workspace */}
        <main className="flex-1 min-h-0 flex overflow-hidden relative pb-14 lg:pb-0">
          {isWebsiteMode && activeWebsiteUrl ? (
            <InteractiveWebsiteStudio
              initialUrl={activeWebsiteUrl}
              viewport={activeWebsiteViewport}
              onChangeViewport={(vp) => {
                setActiveWebsiteViewport(vp);
                saveCurrentProjectState({ activeWebsiteViewport: vp });
              }}
              analysisResult={analysisResult}
              aois={aois}
              imageElement={imageElement}
              visualMode={visualMode}
              onChangeVisualMode={(m) => {
                setVisualMode(m);
                saveCurrentProjectState({ visualMode: m });
              }}
              colormapTheme={colormapTheme}
              heatmapOpacity={heatmapOpacity}
              onChangeHeatmapOpacity={(o) => {
                setHeatmapOpacity(o);
                saveCurrentProjectState({ heatmapOpacity: o });
              }}
              isAnalyzing={isAnalyzing || isCapturingUrl}
              onAnalyzeCurrentPage={async (url, vp) => {
                await handleRepeatAnalysis(url, vp);
              }}
              onRepeatAnalysis={async (url, vp) => {
                await handleRepeatAnalysis(url, vp);
              }}
              onSaveCurrentSnapshot={handleSaveCurrentSnapshot}
              savedSnapshots={currentProject?.savedAnalyses || []}
              onRestoreSnapshot={handleRestoreSnapshot}
            />
          ) : (
            <StudioCanvas
              imageElement={imageElement}
              analysisResult={analysisResult}
              visualMode={visualMode}
              activeLayer={activeLayer}
              onChangeActiveLayer={setActiveLayer}
              colormapTheme={colormapTheme}
              heatmapOpacity={heatmapOpacity}
              fogThreshold={fogThreshold}
              splitPosition={splitPosition}
              scrubberTimeSec={scrubberTimeSec}
              aois={aois}
              onUpdateAOIs={handleUpdateAOIs}
              selectedAoiId={selectedAoiId}
              onSelectAoi={setSelectedAoiId}
              secondaryImageElement={secondaryImageElement}
              showContours={showContours}
              showScanpathOverlay={showScanpathOverlay}
              onToggleScanpathOverlay={setShowScanpathOverlay}
              showAoiOverlay={showAoiOverlay}
              onToggleAoiOverlay={setShowAoiOverlay}
              onChangeVisualMode={(m) => {
                setVisualMode(m);
                saveCurrentProjectState({ visualMode: m });
              }}
            />
          )}

          {/* Desktop Right Inspector Rail */}
          <div className="hidden lg:block h-full w-[340px] shrink-0">
            <StudioMetricsRail
              analysis={analysisResult}
              isAnalyzing={isAnalyzing || isCapturingUrl}
              aois={aois}
              onSelectAoi={setSelectedAoiId}
              selectedAoiId={selectedAoiId}
              onDeleteAoi={handleDeleteAoi}
              onRenameAoi={handleRenameAoi}
              savedSnapshots={currentProject?.savedAnalyses || []}
              onRepeatAnalysis={(url) => handleRepeatAnalysis(url)}
              onSaveSnapshot={handleSaveCurrentSnapshot}
              onRestoreSnapshot={handleRestoreSnapshot}
              onDeleteSnapshot={handleDeleteSnapshot}
            />
          </div>
        </main>

        {/* 4. Mobile Ergonomic Bottom Navigation Bar */}
        <MobileBottomNav
          activeSheet={mobileSheet}
          onSelectSheet={setMobileSheet}
          aoiCount={aois.length}
        />

        {/* 5. Mobile Shadcn Bottom Sheets */}
        <Sheet open={mobileSheet === 'controls'} onOpenChange={(o) => !o && setMobileSheet('none')}>
          <SheetContent side="bottom" className="flex flex-col p-0">
            <SheetHeader className="px-5 pt-1 pb-3 border-b border-border shrink-0">
              <SheetTitle>Visualization Controls</SheetTitle>
              <SheetDescription>Adjust view modes, signal channels, overlays, and gaze playback.</SheetDescription>
            </SheetHeader>
            <div className="flex-1 overflow-y-auto px-5 pt-4">
              <StudioControlsRail {...sharedControlsProps} layout="sheet" />
            </div>
          </SheetContent>
        </Sheet>

        <Sheet open={mobileSheet === 'insights'} onOpenChange={(o) => !o && setMobileSheet('none')}>
          <SheetContent side="bottom" className="flex flex-col p-0 h-[82dvh]">
            <SheetHeader className="sr-only">
              <SheetTitle>Cognitive Diagnostics & AOIs</SheetTitle>
              <SheetDescription>Inspect clarity scores, cognitive load breakdown, AOIs, and history.</SheetDescription>
            </SheetHeader>
            <div className="flex-1 min-h-0 overflow-hidden">
              <StudioMetricsRail
                analysis={analysisResult}
                isAnalyzing={isAnalyzing || isCapturingUrl}
                aois={aois}
                onSelectAoi={(id) => {
                  setSelectedAoiId(id);
                  if (id) setMobileSheet('none');
                }}
                selectedAoiId={selectedAoiId}
                onDeleteAoi={handleDeleteAoi}
                onRenameAoi={handleRenameAoi}
                savedSnapshots={currentProject?.savedAnalyses || []}
                onRepeatAnalysis={(url) => handleRepeatAnalysis(url)}
                onSaveSnapshot={handleSaveCurrentSnapshot}
                onRestoreSnapshot={(snap) => {
                  handleRestoreSnapshot(snap);
                  setMobileSheet('none');
                }}
                onDeleteSnapshot={handleDeleteSnapshot}
                embeddedInSheet
              />
            </div>
          </SheetContent>
        </Sheet>

        <Sheet open={mobileSheet === 'studio'} onOpenChange={(o) => !o && setMobileSheet('none')}>
          <SheetContent side="bottom" className="flex flex-col p-0">
            <SheetHeader className="px-5 pt-1 pb-3 border-b border-border shrink-0">
              <SheetTitle>Studio Settings</SheetTitle>
              <SheetDescription>Configure domain visual prior, model tier, reading direction, and exports.</SheetDescription>
            </SheetHeader>
            <div className="flex-1 overflow-y-auto px-5 pt-4">
              <MobileStudioSheetContent
                domainPreset={domainPreset}
                onChangeDomainPreset={handleChangeDomainPreset}
                modelTier={modelTier}
                onChangeModelTier={handleChangeModelTier}
                scriptDirection={scriptDirection}
                onChangeScriptDirection={handleChangeScriptDirection}
                viewingDuration={viewingDuration}
                onChangeViewingDuration={handleChangeViewingDuration}
                onOpenUpload={() => setIsUploadOpen(true)}
                onOpenExport={() => setIsExportOpen(true)}
                onOpenSpecs={() => setIsSpecsOpen(true)}
                theme={theme}
                onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
                onClose={() => setMobileSheet('none')}
              />
            </div>
          </SheetContent>
        </Sheet>

        {/* 6. Shadcn Dialogs */}
        <StudioUploadModal
          open={isUploadOpen}
          onClose={() => setIsUploadOpen(false)}
          onLoadImage={handleLoadUserImage}
          onCaptureUrl={handleCaptureUrl}
          isCapturingUrl={isCapturingUrl}
          onSelectProceduralSample={loadProceduralSample}
        />

        <StudioExportModal
          open={isExportOpen}
          onClose={() => setIsExportOpen(false)}
          analysis={analysisResult}
          aois={aois}
          domainPreset={domainPreset}
          activeAssetTitle={activeAssetTitle}
        />

        <SpecsModal open={isSpecsOpen} onClose={() => setIsSpecsOpen(false)} />

        <Toaster position="bottom-right" />
      </div>
    </TooltipProvider>
  );
}

export default App;
