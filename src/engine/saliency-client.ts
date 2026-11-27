import { runSaliencyAnalysis, SaliencyOptions } from './saliency-engine';
import { AnalysisProgressStage, SaliencyTensorResult } from '../types/studio';

export interface ExecuteSaliencyOptions extends SaliencyOptions {
  onProgress?: (stage: AnalysisProgressStage) => void;
  forceRecompute?: boolean;
}

interface PendingEntry {
  resolve: (res: SaliencyTensorResult) => void;
  reject: (err: any) => void;
  onProgress?: (stage: AnalysisProgressStage) => void;
  cacheKey: string;
}

// Deterministic fast FNV-1a buffer fingerprint (samples up to ~4096 pixels uniformly across the frame)
export function hashImageBuffer(
  rgba: Uint8ClampedArray,
  width: number,
  height: number
): string {
  let h = 2166136261 >>> 0;
  const len = rgba.length;
  h = Math.imul(h ^ width, 16777619) >>> 0;
  h = Math.imul(h ^ height, 16777619) >>> 0;

  const stride = Math.max(4, Math.floor(len / 4096) & ~3);
  for (let i = 0; i < len; i += stride) {
    const packed =
      (rgba[i] | (rgba[i + 1] << 8) | (rgba[i + 2] << 16) | (rgba[i + 3] << 24)) >>> 0;
    h = Math.imul(h ^ packed, 16777619) >>> 0;
  }
  return `${width}x${height}_${h.toString(16)}`;
}

// LRU Cache of completed saliency results for instant (<1ms) repeat lookups across projects/presets
const MAX_CACHE_ENTRIES = 16;
const resultCache = new Map<string, SaliencyTensorResult>();
let cacheHits = 0;
let cacheMisses = 0;

function getCacheKey(imageHash: string, options: SaliencyOptions): string {
  const preset = options.domainPreset ?? 'ui_ux';
  const tier = options.modelTier ?? 'high';
  const dir = options.scriptDirection ?? 'ltr';
  const dur = options.viewingDuration ?? '3s';
  const maxFix = options.maxFixations ?? 8;
  return `${imageHash}|${preset}|${tier}|${dir}|${dur}|${maxFix}`;
}

function getCachedResult(key: string): SaliencyTensorResult | null {
  const hit = resultCache.get(key);
  if (!hit) return null;
  // Refresh LRU recency
  resultCache.delete(key);
  resultCache.set(key, hit);
  cacheHits++;
  return {
    ...hit,
    computeTimeMs: 1,
    hardwareProfile: hit.hardwareProfile
      ? { ...hit.hardwareProfile, cacheHit: true }
      : undefined,
  };
}

function setCachedResult(key: string, result: SaliencyTensorResult) {
  if (resultCache.has(key)) {
    resultCache.delete(key);
  }
  resultCache.set(key, result);
  if (resultCache.size > MAX_CACHE_ENTRIES) {
    const oldestKey = resultCache.keys().next().value;
    if (oldestKey) resultCache.delete(oldestKey);
  }
}

export function clearSaliencyCache(): void {
  resultCache.clear();
  workerUploadedHashes.clear();
  cacheHits = 0;
  cacheMisses = 0;
}

export function getSaliencyCacheStats(): { entries: number; hits: number; misses: number } {
  return { entries: resultCache.size, hits: cacheHits, misses: cacheMisses };
}

// Track which imageHashes the active worker already holds in memory (max 4, mirrors worker LRU)
const workerUploadedHashes = new Set<string>();
const workerHashOrder: string[] = [];

function recordWorkerImageHash(hash: string) {
  if (workerUploadedHashes.has(hash)) return;
  workerUploadedHashes.add(hash);
  workerHashOrder.push(hash);
  if (workerHashOrder.length > 4) {
    const evicted = workerHashOrder.shift();
    if (evicted) workerUploadedHashes.delete(evicted);
  }
}

let workerInstance: Worker | null = null;
const pendingRequests = new Map<string, PendingEntry>();
let reqCounter = 0;

function getWorker(): Worker | null {
  if (typeof window === 'undefined') return null;
  if (!workerInstance && typeof Worker !== 'undefined') {
    try {
      workerInstance = new Worker(
        new URL('../workers/saliency.worker.ts', import.meta.url),
        { type: 'module' }
      );

      workerInstance.onmessage = (e: MessageEvent) => {
        const { id, type, result, error, progress } = e.data || {};
        const pending = pendingRequests.get(id);
        if (!pending) return;

        if (type === 'STAGE_UPDATE' && progress) {
          pending.onProgress?.(progress);
          return;
        }

        pendingRequests.delete(id);

        if (type === 'ANALYSIS_COMPLETE' && result) {
          setCachedResult(pending.cacheKey, result);
          pending.resolve(result);
        } else if (type === 'ANALYSIS_CANCELLED') {
          pending.reject(Object.assign(new Error('Analysis superseded'), { cancelled: true }));
        } else {
          pending.reject(new Error(error || 'Worker analysis failed'));
        }
      };

      workerInstance.onerror = (err) => {
        console.warn('Saliency worker encountered an error, resetting worker:', err);
        workerInstance = null;
        workerUploadedHashes.clear();
        workerHashOrder.length = 0;
      };
    } catch {
      workerInstance = null;
    }
  }
  return workerInstance;
}

/**
 * Executes visual attention saliency analysis via Web Worker with:
 * - Deterministic LRU result caching (<1ms repeat hits)
 * - Worker-side RGBA caching (zero redundant multi-MB pixel copies on parameter changes)
 * - Live stage progress callbacks
 * - Latest-wins cancellation + automatic synchronous fallback
 */
export async function executeSaliencyAnalysis(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  options: ExecuteSaliencyOptions = {}
): Promise<SaliencyTensorResult> {
  const { onProgress, forceRecompute, ...engineOptions } = options;
  const imageHash = hashImageBuffer(rgba, width, height);
  const cacheKey = getCacheKey(imageHash, engineOptions);

  if (!forceRecompute) {
    const cached = getCachedResult(cacheKey);
    if (cached) {
      onProgress?.({ stage: 'Loaded from cache', progress: 100, detail: '< 1 ms' });
      return cached;
    }
  }

  cacheMisses++;
  const worker = getWorker();

  if (worker) {
    const seq = ++reqCounter;
    const id = `req_${Date.now()}_${seq}`;
    const alreadyInWorker = workerUploadedHashes.has(imageHash);

    return new Promise<SaliencyTensorResult>((resolve, reject) => {
      const fallbackTimer = setTimeout(() => {
        if (pendingRequests.has(id)) {
          pendingRequests.delete(id);
          console.warn('Worker timed out, executing synchronous fallback...');
          try {
            const syncRes = runSaliencyAnalysis(rgba, width, height, engineOptions);
            setCachedResult(cacheKey, syncRes);
            resolve(syncRes);
          } catch (syncErr) {
            reject(syncErr);
          }
        }
      }, 30000);

      pendingRequests.set(id, {
        cacheKey,
        onProgress,
        resolve: (res) => {
          clearTimeout(fallbackTimer);
          resolve(res);
        },
        reject: (err) => {
          clearTimeout(fallbackTimer);
          if (err?.cancelled) {
            reject(err);
            return;
          }
          console.warn('Worker rejected request, falling back to sync:', err);
          // Reset worker hash knowledge in case cached buffer was lost
          workerUploadedHashes.delete(imageHash);
          try {
            const syncRes = runSaliencyAnalysis(rgba, width, height, engineOptions);
            setCachedResult(cacheKey, syncRes);
            resolve(syncRes);
          } catch (syncErr) {
            reject(syncErr);
          }
        },
      });

      try {
        if (alreadyInWorker) {
          worker.postMessage({
            id,
            seq,
            type: 'RUN_ANALYSIS',
            imageHash,
            width,
            height,
            options: engineOptions,
          });
        } else {
          recordWorkerImageHash(imageHash);
          worker.postMessage({
            id,
            seq,
            type: 'RUN_ANALYSIS',
            imageHash,
            rgba,
            width,
            height,
            options: engineOptions,
          });
        }
      } catch {
        clearTimeout(fallbackTimer);
        pendingRequests.delete(id);
        workerUploadedHashes.delete(imageHash);
        const syncRes = runSaliencyAnalysis(rgba, width, height, engineOptions);
        setCachedResult(cacheKey, syncRes);
        resolve(syncRes);
      }
    });
  }

  // Synchronous execution fallback (Node.js / unsupported worker envs)
  const syncRes = runSaliencyAnalysis(rgba, width, height, engineOptions);
  setCachedResult(cacheKey, syncRes);
  return syncRes;
}
