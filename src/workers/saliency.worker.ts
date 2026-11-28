import { runSaliencyAnalysis, SaliencyOptions } from '../engine/saliency-engine';
import { AnalysisProgressStage } from '../types/studio';

interface OrtTensor {
  data: Float32Array | ArrayLike<number>;
}

interface OrtInferenceSession {
  inputNames: readonly string[];
  outputNames: readonly string[];
  run(feeds: Record<string, OrtTensor>): Promise<Record<string, OrtTensor>>;
}

interface OrtRuntime {
  env: {
    wasm?: {
      wasmPaths?: string;
      numThreads?: number;
      simd?: boolean;
    };
  };
  Tensor: new (type: string, data: Float32Array, dims: number[]) => OrtTensor;
  InferenceSession: {
    create(
      modelPath: string,
      options?: { executionProviders?: string[]; graphOptimizationLevel?: string }
    ): Promise<OrtInferenceSession>;
  };
}

const ORT_CDN_BASE = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.20.1/dist/';
let cachedOrtRuntime: OrtRuntime | null = null;
let ortLoadPromise: Promise<OrtRuntime | null> | null = null;
let ortUnavailable = false;

async function loadOrtRuntime(): Promise<OrtRuntime | null> {
  if (cachedOrtRuntime) return cachedOrtRuntime;
  if (ortUnavailable) return null;
  if (ortLoadPromise) return ortLoadPromise;

  ortLoadPromise = (async () => {
    try {
      const mod = await import(/* @vite-ignore */ `${ORT_CDN_BASE}ort.min.mjs`);
      const runtime = (mod?.default || mod) as OrtRuntime;
      if (runtime && runtime.InferenceSession && runtime.Tensor) {
        cachedOrtRuntime = runtime;
        return runtime;
      }
      ortUnavailable = true;
      return null;
    } catch {
      ortUnavailable = true;
      return null;
    } finally {
      ortLoadPromise = null;
    }
  })();

  return ortLoadPromise;
}

export interface SaliencyWorkerRequest {
  id: string;
  seq?: number;
  type: 'RUN_ANALYSIS' | 'CANCEL_ALL';
  imageHash?: string;
  rgba?: Uint8ClampedArray;
  width?: number;
  height?: number;
  options?: SaliencyOptions;
}

export interface SaliencyWorkerResponse {
  id: string;
  type: 'ANALYSIS_COMPLETE' | 'ANALYSIS_ERROR' | 'ANALYSIS_CANCELLED' | 'STAGE_UPDATE';
  result?: any;
  error?: string;
  progress?: AnalysisProgressStage;
}

export interface HardwareProfile {
  tierName: string;
  threads: number;
  passes: number;
  provider: string;
  vramMb: number;
  workResolution: string;
  description: string;
  latencyMs?: number;
  neuralActive?: boolean;
  resolvedModel?: string;
  cacheHit?: boolean;
}

export function getTierHardwareProfile(tier: string): HardwareProfile {
  const norm =
    tier === 'deep_ensemble'
      ? 'max'
      : tier === 'fast_browser'
      ? 'fast'
      : tier === 'hybrid'
      ? 'high'
      : tier;

  const concurrency =
    typeof navigator !== 'undefined' && navigator.hardwareConcurrency
      ? navigator.hardwareConcurrency
      : 4;

  switch (norm) {
    case 'low':
    case 'hand_crafted':
      return {
        tierName: 'Low (Pure Math)',
        threads: 1,
        passes: 0,
        provider: 'Deterministic Vision Math (CPU)',
        vramMb: 0,
        workResolution: '512px Grid',
        description: 'Pure closed-form vision science with zero neural weights (w_L = 0). Minimal compute footprint.',
      };
    case 'fast':
      return {
        tierName: 'Fast (MobileNetV3)',
        threads: Math.min(2, concurrency),
        passes: 1,
        provider: 'WASM SIMD (1-Pass Student)',
        vramMb: 15,
        workResolution: '512px Grid (1 Global Pass)',
        description: 'Lightweight distilled student model optimized for speed & battery efficiency (~15ms latency).',
      };
    case 'medium':
      return {
        tierName: 'Medium (Standard ONNX)',
        threads: Math.min(4, concurrency),
        passes: 1,
        provider: 'WebGL / WASM SIMD (Balanced)',
        vramMb: 35,
        workResolution: '640px Grid (Edge Refined)',
        description: 'Balanced convolutional neural extractor with Sobel edge-guided spatial alignment.',
      };
    case 'high':
      return {
        tierName: 'High (Hybrid Industry Standard)',
        threads: Math.min(8, concurrency),
        passes: 2,
        provider: 'WebGPU / WASM SIMD (2-Pass Foveal)',
        vramMb: 65,
        workResolution: '768px Grid (Global + Foveal Hotspot)',
        description: 'Reference MobileNetV3-Large ASPP with 2-pass foveal refinement on key attention hotspots.',
      };
    case 'max':
      return {
        tierName: 'Max (Deep Ensemble)',
        threads: Math.min(16, concurrency),
        passes: 3,
        provider: 'WebGPU / WASM SIMD (3-Pass Pyramid)',
        vramMb: 110,
        workResolution: '896px Grid (Deep Contextual Pyramid)',
        description: 'Multi-scale ensemble with 3 progressive forward passes fusing global scene and zoomed affordances.',
      };
    case 'ultra':
    default:
      return {
        tierName: 'Ultra (Peak Quadrant Ensemble)',
        threads: Math.max(4, concurrency),
        passes: 5,
        provider: 'WebGPU / WASM SIMD (5-Pass Quadrants)',
        vramMb: 160,
        workResolution: '1024px Grid (Full Quadrant Saturation)',
        description: 'Maximum spatial saturation: 5 neural passes across full frame and 4 overlapping high-res foveal quadrants.',
      };
  }
}

// Worker-side LRU cache of uploaded RGBA buffers keyed by imageHash so parameter tweaks
// (preset / tier / direction / duration) avoid re-copying multi-MB pixel arrays.
const MAX_CACHED_IMAGES = 4;
const cachedImages = new Map<string, { rgba: Uint8ClampedArray; width: number; height: number }>();

function rememberImage(hash: string, rgba: Uint8ClampedArray, width: number, height: number) {
  if (cachedImages.has(hash)) {
    cachedImages.delete(hash);
  }
  cachedImages.set(hash, { rgba, width, height });
  if (cachedImages.size > MAX_CACHED_IMAGES) {
    const oldestKey = cachedImages.keys().next().value;
    if (oldestKey) cachedImages.delete(oldestKey);
  }
}

// Global per-model-path cached ONNX InferenceSession instances & known-missing cache
interface ResolvedOnnxSession {
  ort: OrtRuntime;
  session: OrtInferenceSession;
  resolvedModel: string;
}

const onnxSessions = new Map<string, ResolvedOnnxSession>();
const onnxSessionPromises = new Map<string, Promise<ResolvedOnnxSession | null>>();
const unavailableModelPaths = new Set<string>();

function getModelBasePath(): string {
  return typeof location !== 'undefined' && location.pathname.includes('/attentix')
    ? '/attentix'
    : '';
}

function getCandidateModelPaths(tier: string): string[] {
  const normalized =
    tier === 'deep_ensemble'
      ? 'max'
      : tier === 'fast_browser'
      ? 'fast'
      : tier === 'hybrid'
      ? 'high'
      : tier;

  const base = getModelBasePath();
  const primary = `${base}/models/attentix_${normalized}.onnx`;
  const fallback = `${base}/models/attentix_fast.onnx`;
  return primary === fallback ? [primary] : [primary, fallback];
}

async function createSessionForUrl(
  modelPath: string,
  threads: number
): Promise<{ ort: OrtRuntime; session: OrtInferenceSession } | null> {
  if (unavailableModelPaths.has(modelPath)) return null;

  // Quick HEAD/GET check so missing tier-specific ONNX files don't spam ORT protobuf errors
  try {
    const res = await fetch(modelPath, { method: 'HEAD' });
    if (!res.ok) {
      unavailableModelPaths.add(modelPath);
      return null;
    }
    const ct = res.headers.get('content-type') || '';
    // Vite SPA dev server returns text/html for missing public files
    if (ct.includes('text/html')) {
      unavailableModelPaths.add(modelPath);
      return null;
    }
  } catch {
    unavailableModelPaths.add(modelPath);
    return null;
  }

  const ort = await loadOrtRuntime();
  if (!ort) return null;

  if (ort.env?.wasm) {
    ort.env.wasm.wasmPaths = ORT_CDN_BASE;
    ort.env.wasm.numThreads =
      typeof self !== 'undefined' && self.crossOriginIsolated ? threads : 1;
    ort.env.wasm.simd = true;
  }

  try {
    const session = await ort.InferenceSession.create(modelPath, {
      executionProviders: ['webgpu', 'webgl', 'wasm'],
      graphOptimizationLevel: 'all',
    });
    return { ort, session };
  } catch {
    try {
      const session = await ort.InferenceSession.create(modelPath, {
        executionProviders: ['wasm'],
        graphOptimizationLevel: 'all',
      });
      return { ort, session };
    } catch {
      unavailableModelPaths.add(modelPath);
      return null;
    }
  }
}

async function getOrInitOnnxSession(tier: string): Promise<ResolvedOnnxSession | null> {
  const candidates = getCandidateModelPaths(tier);
  const profile = getTierHardwareProfile(tier);

  // Reuse an already-loaded session if any candidate is warm
  for (const path of candidates) {
    const cached = onnxSessions.get(path);
    if (cached) return cached;
  }

  const cacheKey = candidates[0];
  if (onnxSessionPromises.has(cacheKey)) {
    return onnxSessionPromises.get(cacheKey)!;
  }

  const promise = (async (): Promise<ResolvedOnnxSession | null> => {
    try {
      for (const path of candidates) {
        const existing = onnxSessions.get(path);
        if (existing) return existing;

        const created = await createSessionForUrl(path, profile.threads);
        if (created) {
          const shortName = path.split('/').pop() || path;
          const resolved: ResolvedOnnxSession = {
            ort: created.ort,
            session: created.session,
            resolvedModel: shortName,
          };
          onnxSessions.set(path, resolved);
          return resolved;
        }
      }
      return null;
    } finally {
      onnxSessionPromises.delete(cacheKey);
    }
  })();

  onnxSessionPromises.set(cacheKey, promise);
  return promise;
}

/**
 * Pre-processes input RGBA buffer into 1x3x288x384 float32 tensor
 */
function prepareModelInputTensor(
  ort: OrtRuntime,
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  modelW = 384,
  modelH = 288
): OrtTensor {
  const planeSize = modelH * modelW;
  const floatArr = new Float32Array(3 * planeSize);
  const inv255 = 1 / 255;

  const scaleX = width / modelW;
  const scaleY = height / modelH;

  for (let y = 0; y < modelH; y++) {
    const srcY = Math.min(height - 1, (y * scaleY) | 0);
    const srcRow = srcY * width;
    const dstRow = y * modelW;

    for (let x = 0; x < modelW; x++) {
      const srcX = Math.min(width - 1, (x * scaleX) | 0);
      const srcIdx = (srcRow + srcX) << 2;
      const dstIdx = dstRow + x;

      floatArr[dstIdx] = rgba[srcIdx] * inv255;
      floatArr[planeSize + dstIdx] = rgba[srcIdx + 1] * inv255;
      floatArr[planeSize * 2 + dstIdx] = rgba[srcIdx + 2] * inv255;
    }
  }

  return new ort.Tensor('float32', floatArr, [1, 3, modelH, modelW]);
}

function extractCropRgba(
  srcRgba: Uint8ClampedArray,
  srcW: number,
  srcH: number,
  cropX: number,
  cropY: number,
  cropW: number,
  cropH: number
): Uint8ClampedArray {
  const dst = new Uint8ClampedArray(cropW * cropH * 4);
  const safeX = Math.max(0, Math.min(srcW - 1, cropX));
  const copyCols = Math.min(cropW, srcW - safeX);

  for (let dy = 0; dy < cropH; dy++) {
    const sy = Math.min(srcH - 1, Math.max(0, cropY + dy));
    const srcStart = (sy * srcW + safeX) * 4;
    const dstStart = dy * cropW * 4;
    dst.set(srcRgba.subarray(srcStart, srcStart + copyCols * 4), dstStart);
  }
  return dst;
}

function resampleFloatMap(
  src: Float32Array,
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number
): Float32Array {
  if (srcW === dstW && srcH === dstH) return new Float32Array(src);
  const dst = new Float32Array(dstW * dstH);
  const scaleX = srcW / dstW;
  const scaleY = srcH / dstH;

  for (let y = 0; y < dstH; y++) {
    const srcY = y * scaleY;
    const y0 = srcY | 0;
    const y1 = y0 + 1 < srcH ? y0 + 1 : srcH - 1;
    const wy = srcY - y0;
    const invWy = 1 - wy;
    const row0 = y0 * srcW;
    const row1 = y1 * srcW;
    const dstRow = y * dstW;

    for (let x = 0; x < dstW; x++) {
      const srcX = x * scaleX;
      const x0 = srcX | 0;
      const x1 = x0 + 1 < srcW ? x0 + 1 : srcW - 1;
      const wx = srcX - x0;
      const invWx = 1 - wx;

      const top = src[row0 + x0] * invWx + src[row0 + x1] * wx;
      const bottom = src[row1 + x0] * invWx + src[row1 + x1] * wx;
      dst[dstRow + x] = top * invWy + bottom * wy;
    }
  }
  return dst;
}

function blendCropIntoMap(
  targetMap: Float32Array,
  targetW: number,
  targetH: number,
  cropPred: Float32Array,
  cropW: number,
  cropH: number,
  dstX: number,
  dstY: number,
  blendWeight: number = 0.45
) {
  const upscaledCrop = resampleFloatMap(cropPred, 384, 288, cropW, cropH);
  const halfW = cropW / 2 || 1;
  const halfH = cropH / 2 || 1;

  // Precompute separable 1D Gaussian weights for X
  const wxArr = new Float32Array(cropW);
  for (let dx = 0; dx < cropW; dx++) {
    const nx = (dx - halfW) / halfW;
    wxArr[dx] = Math.exp(-2.0 * nx * nx) * blendWeight;
  }

  for (let dy = 0; dy < cropH; dy++) {
    const ty = dstY + dy;
    if (ty < 0 || ty >= targetH) continue;
    const ny = (dy - halfH) / halfH;
    const wy = Math.exp(-2.0 * ny * ny);
    const targetRow = ty * targetW;
    const cropRow = dy * cropW;

    for (let dx = 0; dx < cropW; dx++) {
      const tx = dstX + dx;
      if (tx < 0 || tx >= targetW) continue;
      const fovealWeight = wxArr[dx] * wy;
      const targetIdx = targetRow + tx;
      targetMap[targetIdx] =
        (1.0 - fovealWeight) * targetMap[targetIdx] + fovealWeight * upscaledCrop[cropRow + dx];
    }
  }
}

async function evaluateSingleTensorPass(
  ort: OrtRuntime,
  session: OrtInferenceSession,
  cropRgba: Uint8ClampedArray,
  cropW: number,
  cropH: number
): Promise<Float32Array> {
  const inputName = session.inputNames[0] || 'input_image';
  const outputName = session.outputNames[0] || 'saliency_map';

  const inputTensor = prepareModelInputTensor(ort, cropRgba, cropW, cropH, 384, 288);
  const output = await session.run({ [inputName]: inputTensor });
  const rawPred = output[outputName];
  return rawPred?.data
    ? new Float32Array(rawPred.data as Float32Array)
    : new Float32Array(384 * 288);
}

let latestAcceptedSeq = 0;

function postProgress(id: string, stage: string, progress: number, detail?: string) {
  (self as unknown as Worker).postMessage({
    id,
    type: 'STAGE_UPDATE',
    progress: { stage, progress, detail },
  } satisfies SaliencyWorkerResponse);
}

async function runTierOnnxInference(
  ort: OrtRuntime,
  session: OrtInferenceSession,
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  tier: string,
  reqId: string,
  reqSeq: number
): Promise<Float32Array | null> {
  const norm =
    tier === 'deep_ensemble'
      ? 'max'
      : tier === 'fast_browser'
      ? 'fast'
      : tier === 'hybrid'
      ? 'high'
      : tier;

  const totalPasses =
    norm === 'fast' || norm === 'medium' ? 1 : norm === 'high' ? 2 : norm === 'max' ? 3 : 5;

  postProgress(reqId, `Neural pass 1/${totalPasses}`, 20, 'Global scene context');
  const globalPass = await evaluateSingleTensorPass(ort, session, rgba, width, height);
  if (reqSeq < latestAcceptedSeq) return null;

  const fullMap = resampleFloatMap(globalPass, 384, 288, width, height);
  if (norm === 'fast' || norm === 'medium') {
    return fullMap;
  }

  if (norm === 'high') {
    postProgress(reqId, 'Neural pass 2/2', 45, 'Foveal hotspot refinement');
    let maxVal = -1;
    let maxIdx = 0;
    const stride = Math.max(1, Math.floor(fullMap.length / 5000));
    for (let i = 0; i < fullMap.length; i += stride) {
      if (fullMap[i] > maxVal) {
        maxVal = fullMap[i];
        maxIdx = i;
      }
    }

    const peakX = maxIdx % width;
    const peakY = Math.floor(maxIdx / width);
    const cropW = Math.max(64, Math.round(width * 0.55));
    const cropH = Math.max(48, Math.round(height * 0.55));
    const cropX = Math.max(0, Math.min(width - cropW, Math.round(peakX - cropW / 2)));
    const cropY = Math.max(0, Math.min(height - cropH, Math.round(peakY - cropH / 2)));

    const cropRgba = extractCropRgba(rgba, width, height, cropX, cropY, cropW, cropH);
    const fovealPass = await evaluateSingleTensorPass(ort, session, cropRgba, cropW, cropH);
    if (reqSeq < latestAcceptedSeq) return null;

    blendCropIntoMap(fullMap, width, height, fovealPass, cropW, cropH, cropX, cropY, 0.45);
    return fullMap;
  }

  if (norm === 'max') {
    postProgress(reqId, 'Neural pass 2/3', 36, 'Central contextual pyramid');
    const zoomW = Math.max(64, Math.round(width * 0.7));
    const zoomH = Math.max(48, Math.round(height * 0.7));
    const zoomX = Math.round((width - zoomW) / 2);
    const zoomY = Math.round((height - zoomH) / 2);
    const zoomRgba = extractCropRgba(rgba, width, height, zoomX, zoomY, zoomW, zoomH);
    const zoomPass = await evaluateSingleTensorPass(ort, session, zoomRgba, zoomW, zoomH);
    if (reqSeq < latestAcceptedSeq) return null;
    blendCropIntoMap(fullMap, width, height, zoomPass, zoomW, zoomH, zoomX, zoomY, 0.35);

    postProgress(reqId, 'Neural pass 3/3', 54, 'Micro-affordance hotspot');
    let maxVal = -1;
    let maxIdx = 0;
    const stride = Math.max(1, Math.floor(fullMap.length / 5000));
    for (let i = 0; i < fullMap.length; i += stride) {
      if (fullMap[i] > maxVal) {
        maxVal = fullMap[i];
        maxIdx = i;
      }
    }
    const peakX = maxIdx % width;
    const peakY = Math.floor(maxIdx / width);
    const hotW = Math.max(64, Math.round(width * 0.45));
    const hotH = Math.max(48, Math.round(height * 0.45));
    const hotX = Math.max(0, Math.min(width - hotW, Math.round(peakX - hotW / 2)));
    const hotY = Math.max(0, Math.min(height - hotH, Math.round(peakY - hotH / 2)));
    const hotRgba = extractCropRgba(rgba, width, height, hotX, hotY, hotW, hotH);
    const hotPass = await evaluateSingleTensorPass(ort, session, hotRgba, hotW, hotH);
    if (reqSeq < latestAcceptedSeq) return null;
    blendCropIntoMap(fullMap, width, height, hotPass, hotW, hotH, hotX, hotY, 0.45);

    return fullMap;
  }

  // Ultra: 5-pass overlapping quadrant ensemble
  const quadW = Math.max(64, Math.round(width * 0.58));
  const quadH = Math.max(48, Math.round(height * 0.58));
  const quadrants = [
    { x: 0, y: 0, label: 'Top-left quadrant' },
    { x: Math.max(0, width - quadW), y: 0, label: 'Top-right quadrant' },
    { x: 0, y: Math.max(0, height - quadH), label: 'Bottom-left quadrant' },
    { x: Math.max(0, width - quadW), y: Math.max(0, height - quadH), label: 'Bottom-right quadrant' },
  ];

  for (let q = 0; q < quadrants.length; q++) {
    const quad = quadrants[q];
    postProgress(reqId, `Neural pass ${q + 2}/5`, 28 + q * 8, quad.label);
    const qRgba = extractCropRgba(rgba, width, height, quad.x, quad.y, quadW, quadH);
    const qPass = await evaluateSingleTensorPass(ort, session, qRgba, quadW, quadH);
    if (reqSeq < latestAcceptedSeq) return null;
    blendCropIntoMap(fullMap, width, height, qPass, quadW, quadH, quad.x, quad.y, 0.4);
  }

  let min = Infinity;
  let max = -Infinity;
  for (let i = 0; i < fullMap.length; i++) {
    const v = fullMap[i];
    if (v < min) min = v;
    if (v > max) max = v;
  }
  const range = max - min || 1e-6;
  for (let i = 0; i < fullMap.length; i++) {
    fullMap[i] = (fullMap[i] - min) / range;
  }

  return fullMap;
}

// Listen for worker requests in worker global scope
if (typeof self !== 'undefined' && typeof (self as any).window === 'undefined') {
  (self as unknown as Worker).onmessage = async (e: MessageEvent<SaliencyWorkerRequest>) => {
    const data = e.data;
    if (!data) return;

    if (data.type === 'CANCEL_ALL') {
      latestAcceptedSeq = Math.max(latestAcceptedSeq, (data.seq ?? latestAcceptedSeq) + 1);
      return;
    }

    if (data.type === 'RUN_ANALYSIS') {
      const reqSeq = data.seq ?? ++latestAcceptedSeq;
      if (reqSeq > latestAcceptedSeq) {
        latestAcceptedSeq = reqSeq;
      }

      try {
        // Resolve pixel buffer (either newly transferred or recalled from worker LRU cache)
        let rgba = data.rgba;
        let width = data.width ?? 0;
        let height = data.height ?? 0;

        if (rgba && data.imageHash) {
          rememberImage(data.imageHash, rgba, width, height);
        } else if (!rgba && data.imageHash) {
          const cached = cachedImages.get(data.imageHash);
          if (cached) {
            rgba = cached.rgba;
            width = cached.width;
            height = cached.height;
          }
        }

        if (!rgba || width <= 0 || height <= 0) {
          throw new Error('Missing image buffer in saliency worker');
        }

        const options = data.options || {};
        const tier = options.modelTier || 'high';
        const isLowMath = tier === 'low' || tier === 'hand_crafted';
        const profile = getTierHardwareProfile(tier);

        postProgress(data.id, 'Preparing visual tensor', 8, `${width}×${height}`);

        let externalLearnedMap: Float32Array | undefined = undefined;
        const inferenceStart = performance.now();

        if (!isLowMath) {
          try {
            const resolved = await getOrInitOnnxSession(tier);
            if (reqSeq < latestAcceptedSeq) {
              (self as unknown as Worker).postMessage({
                id: data.id,
                type: 'ANALYSIS_CANCELLED',
              } satisfies SaliencyWorkerResponse);
              return;
            }
            if (resolved) {
              const pred = await runTierOnnxInference(
                resolved.ort,
                resolved.session,
                rgba,
                width,
                height,
                tier,
                data.id,
                reqSeq
              );
              if (pred === null || reqSeq < latestAcceptedSeq) {
                (self as unknown as Worker).postMessage({
                  id: data.id,
                  type: 'ANALYSIS_CANCELLED',
                } satisfies SaliencyWorkerResponse);
                return;
              }
              externalLearnedMap = pred;
              profile.neuralActive = true;
              profile.resolvedModel = resolved.resolvedModel;
            } else {
              profile.neuralActive = false;
              profile.resolvedModel = 'Vision Science Calibration';
            }
          } catch (onnxErr) {
            console.warn(`ONNX inference error in worker for tier ${tier}:`, onnxErr);
            profile.neuralActive = false;
          }
        } else {
          profile.neuralActive = false;
          profile.resolvedModel = 'Closed-Form Math';
        }

        if (reqSeq < latestAcceptedSeq) {
          (self as unknown as Worker).postMessage({
            id: data.id,
            type: 'ANALYSIS_CANCELLED',
          } satisfies SaliencyWorkerResponse);
          return;
        }

        profile.latencyMs = Math.round(performance.now() - inferenceStart);
        postProgress(data.id, 'Fusing 11 vision channels', 68, `${profile.workResolution}`);

        const mergedOptions: SaliencyOptions = {
          ...options,
          externalLearnedMap: externalLearnedMap || options.externalLearnedMap,
          hardwareProfile: profile,
        };

        const result = runSaliencyAnalysis(rgba, width, height, mergedOptions);
        postProgress(data.id, 'Finalizing scanpath & AOIs', 96);

        (self as unknown as Worker).postMessage({
          id: data.id,
          type: 'ANALYSIS_COMPLETE',
          result,
        } satisfies SaliencyWorkerResponse);
      } catch (err: any) {
        (self as unknown as Worker).postMessage({
          id: data.id,
          type: 'ANALYSIS_ERROR',
          error: err?.message || String(err),
        } satisfies SaliencyWorkerResponse);
      }
    }
  };
}
