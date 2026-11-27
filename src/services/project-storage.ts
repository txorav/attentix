import {
  AOIRegion,
  ColormapTheme,
  DomainPreset,
  ModelTier,
  SavedAnalysisSnapshot,
  ScriptDirection,
  ViewingDuration,
  ViewportMode,
  VisualMode,
} from '../types/studio';

export type ProjectSourceType = 'upload' | 'url' | 'benchmark';

export interface StudioProject {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  imageDataUrl: string;
  width: number;
  height: number;
  domainPreset: DomainPreset;
  modelTier?: ModelTier;
  scriptDirection?: ScriptDirection;
  viewingDuration?: ViewingDuration;
  aois: AOIRegion[];
  visualMode: VisualMode;
  colormapTheme: ColormapTheme;
  heatmapOpacity: number;
  fogThreshold: number;
  splitPosition: number;
  scrubberTimeSec: number;
  starred?: boolean;
  notes?: string;
  tags?: string[];
  sourceType?: ProjectSourceType;
  metrics?: {
    clarityScore: number;
    cognitiveLoadScore: number;
    colorLoadScore?: number;
    shapeLoadScore?: number;
    textLoadScore?: number;
    aoiCount?: number;
    fixationsCount?: number;
  };
  // Website Live Interactive Browser & AI Analysis History
  websiteUrl?: string;
  isWebsiteProject?: boolean;
  activeWebsiteViewport?: ViewportMode;
  savedAnalyses?: SavedAnalysisSnapshot[];
}

export interface StorageUsageInfo {
  usedBytes: number;
  estimatedQuotaBytes: number;
  percentUsed: number;
  projectCount: number;
}

const STORAGE_PROJECTS_KEY = 'attentix_studio_projects';
const STORAGE_ACTIVE_ID_KEY = 'attentix_studio_active_id';
const ESTIMATED_QUOTA_BYTES = 5 * 1024 * 1024; // 5 MB standard localStorage budget

let idCounter = 0;
export function generateUniqueId(prefix = 'proj'): string {
  idCounter++;
  return `${prefix}_${Date.now()}_${idCounter}`;
}

export function inferProjectSourceType(project: StudioProject): ProjectSourceType {
  if (project.sourceType) return project.sourceType;
  if (project.isWebsiteProject || project.websiteUrl) return 'url';
  return 'upload';
}

/**
 * Loads all saved projects from localStorage
 */
export function loadAllProjects(): StudioProject[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(STORAGE_PROJECTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    console.warn('Failed to load projects from storage:', err);
    return [];
  }
}

function compactSnapshotForStorage(snapshot: SavedAnalysisSnapshot): SavedAnalysisSnapshot {
  if (!snapshot?.analysisResult) return snapshot;
  const {
    saliencyMap: _s1,
    saliencyRaw: _s2,
    contrastMap: _s3,
    saturationMap: _s4,
    uniquenessMap: _s5,
    clusterMap: _s6,
    colorMap: _s7,
    intensityMap: _s8,
    structureMap: _s9,
    colorLoadMap: _s10,
    shapeMap: _s11,
    textMap: _s12,
    cognitiveLoadMap: _s13,
    learnedMap: _s14,
    facesMap: _s15,
    entropyGrid: _s16,
    contributions: _s17,
    ...compactResult
  } = snapshot.analysisResult;

  return {
    ...snapshot,
    analysisResult: compactResult as SavedAnalysisSnapshot['analysisResult'],
  };
}

function compactProjectsForStorage(projects: StudioProject[]): StudioProject[] {
  return projects.map((p) =>
    p.savedAnalyses && p.savedAnalyses.length > 0
      ? { ...p, savedAnalyses: p.savedAnalyses.map(compactSnapshotForStorage) }
      : p
  );
}

/**
 * Saves all projects to localStorage with quota-safety
 */
export function saveAllProjects(projects: StudioProject[]): boolean {
  if (typeof window === 'undefined') return false;
  const compact = compactProjectsForStorage(projects);
  try {
    localStorage.setItem(STORAGE_PROJECTS_KEY, JSON.stringify(compact));
    return true;
  } catch (err) {
    console.warn('LocalStorage quota reached, pruning oldest project payloads:', err);
    try {
      const trimmed = compact.slice(-12).map((p, idx, arr) => {
        if (idx < arr.length - 3 && p.imageDataUrl.length > 50000) {
          return { ...p, imageDataUrl: '' };
        }
        return p;
      });
      localStorage.setItem(STORAGE_PROJECTS_KEY, JSON.stringify(trimmed));
      return true;
    } catch {
      return false;
    }
  }
}

/**
 * Returns localStorage footprint estimate for the workspace
 */
export function getStorageUsageInfo(projects?: StudioProject[]): StorageUsageInfo {
  const list = projects ?? loadAllProjects();
  if (typeof window === 'undefined') {
    return {
      usedBytes: 0,
      estimatedQuotaBytes: ESTIMATED_QUOTA_BYTES,
      percentUsed: 0,
      projectCount: list.length,
    };
  }
  try {
    const raw = localStorage.getItem(STORAGE_PROJECTS_KEY) || '';
    const usedBytes = raw.length * 2; // UTF-16 code units
    return {
      usedBytes,
      estimatedQuotaBytes: ESTIMATED_QUOTA_BYTES,
      percentUsed: Math.min(100, Math.round((usedBytes / ESTIMATED_QUOTA_BYTES) * 100)),
      projectCount: list.length,
    };
  } catch {
    return {
      usedBytes: 0,
      estimatedQuotaBytes: ESTIMATED_QUOTA_BYTES,
      percentUsed: 0,
      projectCount: list.length,
    };
  }
}

/**
 * Retrieves the currently active project ID
 */
export function getActiveProjectId(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return localStorage.getItem(STORAGE_ACTIVE_ID_KEY);
  } catch {
    return null;
  }
}

/**
 * Sets the currently active project ID
 */
export function setActiveProjectId(id: string): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_ACTIVE_ID_KEY, id);
  } catch {}
}

/**
 * Saves or updates a specific project
 */
export function persistProject(project: StudioProject): void {
  const all = loadAllProjects();
  const index = all.findIndex((p) => p.id === project.id);
  const updated = { ...project, updatedAt: Date.now() };

  if (index >= 0) {
    all[index] = updated;
  } else {
    all.push(updated);
  }

  saveAllProjects(all);
  setActiveProjectId(updated.id);
}

/**
 * Deletes a project by ID
 */
export function removeProject(id: string): StudioProject[] {
  const all = loadAllProjects();
  const filtered = all.filter((p) => p.id !== id);
  saveAllProjects(filtered);

  const activeId = getActiveProjectId();
  if (activeId === id) {
    const nextId = filtered.length > 0 ? filtered[filtered.length - 1].id : '';
    if (nextId) {
      setActiveProjectId(nextId);
    } else {
      localStorage.removeItem(STORAGE_ACTIVE_ID_KEY);
    }
  }

  return filtered;
}

/**
 * Deletes multiple projects by ID in one atomic storage update
 */
export function bulkDeleteProjects(ids: string[]): StudioProject[] {
  const idSet = new Set(ids);
  const all = loadAllProjects();
  const filtered = all.filter((p) => !idSet.has(p.id));
  saveAllProjects(filtered);

  const activeId = getActiveProjectId();
  if (activeId && idSet.has(activeId)) {
    const nextId = filtered.length > 0 ? filtered[filtered.length - 1].id : '';
    if (nextId) {
      setActiveProjectId(nextId);
    } else {
      localStorage.removeItem(STORAGE_ACTIVE_ID_KEY);
    }
  }

  return filtered;
}

/**
 * Duplicates a project with fresh IDs and timestamps
 */
export function duplicateProject(id: string): { projects: StudioProject[]; duplicated: StudioProject | null } {
  const all = loadAllProjects();
  const source = all.find((p) => p.id === id);
  if (!source) return { projects: all, duplicated: null };

  const now = Date.now();
  const copy: StudioProject = {
    ...source,
    id: generateUniqueId('proj'),
    name: `${source.name} (Copy)`,
    createdAt: now,
    updatedAt: now,
    aois: (source.aois || []).map((a) => ({ ...a, id: generateUniqueId('aoi') })),
    savedAnalyses: [],
  };

  const updated = [...all, copy];
  saveAllProjects(updated);
  return { projects: updated, duplicated: copy };
}

/**
 * Toggles the starred state of a project
 */
export function toggleStarProject(id: string): StudioProject[] {
  const all = loadAllProjects();
  const updated = all.map((p) =>
    p.id === id ? { ...p, starred: !p.starred, updatedAt: Date.now() } : p
  );
  saveAllProjects(updated);
  return updated;
}

/**
 * Serializes workspace projects into a portable JSON backup string
 */
export function exportProjectsBackup(projects?: StudioProject[]): string {
  const list = projects ?? loadAllProjects();
  return JSON.stringify(
    {
      schema: 'attentix-workspace-v2',
      exportedAt: new Date().toISOString(),
      projects: list,
    },
    null,
    2
  );
}

/**
 * Imports projects from a JSON backup string, merging without overwriting existing IDs
 */
export function importProjectsBackup(jsonText: string): {
  projects: StudioProject[];
  importedCount: number;
} {
  const parsed = JSON.parse(jsonText);
  const incoming: StudioProject[] = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed?.projects)
    ? parsed.projects
    : [];

  const validIncoming = incoming.filter(
    (p) => p && typeof p.name === 'string' && typeof p.domainPreset === 'string'
  );

  if (validIncoming.length === 0) {
    throw new Error('No valid Attentix projects found in backup file');
  }

  const existing = loadAllProjects();
  const existingIds = new Set(existing.map((p) => p.id));
  const merged = [...existing];

  for (const item of validIncoming) {
    const safeId = !item.id || existingIds.has(item.id) ? generateUniqueId('proj') : item.id;
    existingIds.add(safeId);
    merged.push({
      ...item,
      id: safeId,
      aois: Array.isArray(item.aois) ? item.aois : [],
      updatedAt: item.updatedAt || Date.now(),
      createdAt: item.createdAt || Date.now(),
    });
  }

  saveAllProjects(merged);
  return { projects: merged, importedCount: validIncoming.length };
}

/**
 * Appends a saved AI analysis snapshot to a project
 */
export function addAnalysisSnapshotToProject(
  projectId: string,
  snapshot: SavedAnalysisSnapshot
): StudioProject[] {
  const all = loadAllProjects();
  const idx = all.findIndex((p) => p.id === projectId);
  if (idx === -1) return all;

  const currentSnapshots = all[idx].savedAnalyses || [];
  const updatedSnapshots = [snapshot, ...currentSnapshots].slice(0, 20);

  all[idx] = {
    ...all[idx],
    updatedAt: Date.now(),
    savedAnalyses: updatedSnapshots,
  };

  saveAllProjects(all);
  return all;
}

/**
 * Removes a saved analysis snapshot from a project
 */
export function removeAnalysisSnapshotFromProject(
  projectId: string,
  snapshotId: string
): StudioProject[] {
  const all = loadAllProjects();
  const idx = all.findIndex((p) => p.id === projectId);
  if (idx === -1) return all;

  const currentSnapshots = all[idx].savedAnalyses || [];
  const updatedSnapshots = currentSnapshots.filter((s) => s.id !== snapshotId);

  all[idx] = {
    ...all[idx],
    updatedAt: Date.now(),
    savedAnalyses: updatedSnapshots,
  };

  saveAllProjects(all);
  return all;
}
