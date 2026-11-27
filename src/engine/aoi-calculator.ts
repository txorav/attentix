import { AOIRegion, FixationPoint, SaliencyTensorResult } from '../types/studio';
import { computeAOIMetrics as computeAOIMetricsCore } from './saliency-core.mjs';

export { computeAOIMetricsCore as computeAOIMetrics };

export interface AOICalculationResult {
  id: string;
  shareOfAttention: number;
  noticeability: number;
  ttffMs: number | null;
  meanSaliency: number;
  areaPct: number;
}

interface SummedAreaEntry {
  width: number;
  height: number;
  stride: number;
  sat: Float64Array;
  total: number;
}

/**
 * WeakMap cache for 2D Summed-Area Tables (Integral Images) keyed by saliency Float32Array.
 * Turns repeated O(W*H) AOI bounding-box integrations into O(1) (4 array lookups) for
 * smooth 120fps dragging and resizing on desktop & mobile.
 */
const satCache = new WeakMap<Float32Array, SummedAreaEntry>();

function getOrBuildSAT(
  saliencyMap: Float32Array,
  width: number,
  height: number
): SummedAreaEntry {
  const existing = satCache.get(saliencyMap);
  if (existing && existing.width === width && existing.height === height) {
    return existing;
  }

  const stride = width + 1;
  const sat = new Float64Array(stride * (height + 1));

  for (let y = 0; y < height; y++) {
    const srcRow = y * width;
    const prevSatRow = y * stride;
    const currSatRow = (y + 1) * stride;
    let rowSum = 0;

    for (let x = 0; x < width; x++) {
      rowSum += saliencyMap[srcRow + x];
      sat[currSatRow + x + 1] = sat[prevSatRow + x + 1] + rowSum;
    }
  }

  const entry: SummedAreaEntry = {
    width,
    height,
    stride,
    sat,
    total: sat[height * stride + width],
  };
  satCache.set(saliencyMap, entry);
  return entry;
}

/**
 * O(1) AOI spatial integrator backed by a cached 2D Summed-Area Table.
 * Integrates the saliency tensor over [x, y, width, height] in 4 table lookups
 * and computes exact attention share, area lift ratio (noticeability), and intersection TTFF.
 */
export function calculateAOIMetrics(
  aoi: { x: number; y: number; width: number; height: number },
  saliencyMap: Float32Array,
  mapWidth: number,
  mapHeight: number,
  fixations: FixationPoint[] = []
): {
  shareOfAttention: number;
  noticeability: number;
  ttffMs: number | null;
  meanSaliency: number;
  areaPct: number;
} {
  const totalPixels = mapWidth * mapHeight;
  if (totalPixels === 0 || saliencyMap.length !== totalPixels) {
    return {
      shareOfAttention: 0,
      noticeability: 0,
      ttffMs: null,
      meanSaliency: 0,
      areaPct: 0,
    };
  }

  const { sat, stride, total: totalIntegral } = getOrBuildSAT(saliencyMap, mapWidth, mapHeight);

  // Clamp bounding box coordinates to image boundaries
  const startX = Math.max(0, Math.min(mapWidth - 1, Math.round(aoi.x)));
  const endX = Math.max(0, Math.min(mapWidth, Math.round(aoi.x + aoi.width)));
  const startY = Math.max(0, Math.min(mapHeight - 1, Math.round(aoi.y)));
  const endY = Math.max(0, Math.min(mapHeight, Math.round(aoi.y + aoi.height)));

  const boxW = Math.max(0, endX - startX);
  const boxH = Math.max(0, endY - startY);
  const boxPixels = boxW * boxH;

  if (boxPixels === 0 || totalIntegral <= 1e-7) {
    return {
      shareOfAttention: 0,
      noticeability: 0,
      ttffMs: null,
      meanSaliency: 0,
      areaPct: 0,
    };
  }

  // O(1) inclusion-exclusion lookup on the 2D Summed-Area Table
  const boxIntegral = Math.max(
    0,
    sat[endY * stride + endX] -
      sat[startY * stride + endX] -
      sat[endY * stride + startX] +
      sat[startY * stride + startX]
  );

  const shareOfAttention = Number(((boxIntegral / totalIntegral) * 100).toFixed(1));
  const areaPct = Number(((boxPixels / totalPixels) * 100).toFixed(1));
  const meanSaliency = Number((boxIntegral / boxPixels).toFixed(3));

  // Noticeability is the density lift ratio (Attention Share % / Area Share %); zero for baseline noise (<2%)
  const noticeability =
    areaPct > 0 && shareOfAttention >= 2.0
      ? Number((shareOfAttention / areaPct).toFixed(2))
      : 0;

  // Find first fixation intersecting this AOI
  let minTTFF: number | null = null;
  for (const fix of fixations) {
    if (fix.x >= startX && fix.x <= endX && fix.y >= startY && fix.y <= endY) {
      if (minTTFF === null || fix.ttffMs < minTTFF) {
        minTTFF = fix.ttffMs;
      }
    }
  }

  return {
    shareOfAttention,
    noticeability,
    ttffMs: minTTFF,
    meanSaliency,
    areaPct,
  };
}

/**
 * Re-integrates an array of AOIRegion objects against a SaliencyTensorResult
 */
export function recalculateAllAOIs(
  regions: AOIRegion[],
  saliencyMap: Float32Array,
  mapWidth: number,
  mapHeight: number,
  fixations: FixationPoint[] = []
): AOIRegion[] {
  if (regions.length === 0) return regions;
  return regions.map((aoi) => {
    const metrics = calculateAOIMetrics(aoi, saliencyMap, mapWidth, mapHeight, fixations);
    return {
      ...aoi,
      shareOfAttention: metrics.shareOfAttention,
      noticeability: metrics.noticeability,
      ttffMs: metrics.ttffMs,
    };
  });
}

const AUTO_AOI_PALETTE = [
  '#10b981',
  '#38bdf8',
  '#f59e0b',
  '#ec4899',
  '#8b5cf6',
  '#14b8a6',
];

const CHANNEL_TAG_MAP: Record<string, string> = {
  text: 'Typography',
  faces: 'Human Face',
  shape: 'UI Element',
  contrast: 'High Contrast',
  saturation: 'Chroma',
  rarity: 'Visual Accent',
  cluster: 'Focal Cluster',
  learned: 'Neural Hotspot',
};

/**
 * Converts engine-detected attention peaks (`analysis.aoi`) into editable Studio AOIRegion boxes
 * with exact SAT-integrated metrics and semantic channel tags.
 */
export function convertAutoDetectedAOIs(
  analysis: SaliencyTensorResult,
  maxRegions: number = 5
): AOIRegion[] {
  const rawAois = Array.isArray(analysis.aoi) ? analysis.aoi : [];
  if (rawAois.length === 0) return [];

  const regions: AOIRegion[] = [];
  const limit = Math.min(maxRegions, rawAois.length);

  for (let i = 0; i < limit; i++) {
    const raw = rawAois[i];
    const bbox = raw?.bbox;
    if (!Array.isArray(bbox) || bbox.length < 4) continue;

    const [bx, by, bw, bh] = bbox;
    if (bw < 12 || bh < 12) continue;

    const dominantChannels: string[] = Array.isArray(raw.dominant) ? raw.dominant : [];
    const primaryChannel = dominantChannels[0] || '';
    const semanticTag = CHANNEL_TAG_MAP[primaryChannel] || `Zone ${i + 1}`;
    const label = `Focal ${i + 1} (${semanticTag})`;

    const metrics = calculateAOIMetrics(
      { x: bx, y: by, width: bw, height: bh },
      analysis.saliencyMap,
      analysis.width,
      analysis.height,
      analysis.fixations || []
    );

    regions.push({
      id: `auto_aoi_${Date.now()}_${i + 1}`,
      label,
      x: Math.round(bx),
      y: Math.round(by),
      width: Math.round(bw),
      height: Math.round(bh),
      color: AUTO_AOI_PALETTE[i % AUTO_AOI_PALETTE.length],
      shareOfAttention: metrics.shareOfAttention,
      noticeability: metrics.noticeability,
      ttffMs: metrics.ttffMs,
      semanticTag,
      isAutoDetected: true,
      dominant: dominantChannels,
    });
  }

  return regions;
}
