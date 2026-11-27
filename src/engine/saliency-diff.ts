export interface SaliencyDiffResult {
  width: number;
  height: number;
  /** Signed per-pixel attention shift (B - A) in [-1, 1] */
  diffMap: Float32Array;
  /** Pearson correlation r in [-1, 1] measuring overall spatial distribution similarity */
  correlation: number;
  /** Mean absolute attention shift across all pixels */
  meanAbsShift: number;
  /** Largest single-pixel gain in Version B over Version A */
  maxGain: number;
  /** Largest single-pixel drop in Version B vs Version A (positive magnitude) */
  maxLoss: number;
  /** Percentage of pixels gaining >= threshold attention in B */
  gainAreaPct: number;
  /** Percentage of pixels losing >= threshold attention in B */
  lossAreaPct: number;
}

/**
 * Safely recovers a Float32Array from an in-memory Float32Array, number[], or
 * JSON-deserialized plain object (e.g. from localStorage). Returns null if absent/invalid.
 */
export function hydrateSaliencyMap(raw: unknown, expectedLength?: number): Float32Array | null {
  if (!raw) return null;
  if (raw instanceof Float32Array) {
    if (expectedLength && raw.length !== expectedLength) return null;
    return raw.length > 0 ? raw : null;
  }
  if (Array.isArray(raw)) {
    if (raw.length === 0 || (expectedLength && raw.length !== expectedLength)) return null;
    return Float32Array.from(raw);
  }
  if (typeof raw === 'object') {
    const obj = raw as Record<string, number>;
    const len = expectedLength ?? Object.keys(obj).length;
    if (!len || obj['0'] === undefined) return null;
    const out = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      const v = obj[i];
      out[i] = typeof v === 'number' && Number.isFinite(v) ? v : 0;
    }
    return out;
  }
  return null;
}

/**
 * Bilinearly resamples a Float32Array map to target dimensions
 */
export function resampleSaliencyMap(
  src: Float32Array,
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number
): Float32Array {
  if (srcW === dstW && srcH === dstH) return src;
  const dst = new Float32Array(dstW * dstH);
  const scaleX = srcW / dstW;
  const scaleY = srcH / dstH;

  for (let y = 0; y < dstH; y++) {
    const sy = y * scaleY;
    const y0 = sy | 0;
    const y1 = y0 + 1 < srcH ? y0 + 1 : srcH - 1;
    const wy = sy - y0;
    const invWy = 1 - wy;
    const row0 = y0 * srcW;
    const row1 = y1 * srcW;
    const dstRow = y * dstW;

    for (let x = 0; x < dstW; x++) {
      const sx = x * scaleX;
      const x0 = sx | 0;
      const x1 = x0 + 1 < srcW ? x0 + 1 : srcW - 1;
      const wx = sx - x0;
      const invWx = 1 - wx;

      const top = src[row0 + x0] * invWx + src[row0 + x1] * wx;
      const bottom = src[row1 + x0] * invWx + src[row1 + x1] * wx;
      dst[dstRow + x] = top * invWy + bottom * wy;
    }
  }
  return dst;
}

/**
 * Computes the signed spatial attention shift (Version B - Version A) and distribution statistics.
 * Automatically aligns Version B onto Version A's grid if image dimensions differ.
 */
export function computeSaliencyDiff(
  mapA: Float32Array,
  wA: number,
  hA: number,
  mapB: Float32Array,
  wB: number,
  hB: number,
  shiftThreshold: number = 0.08
): SaliencyDiffResult {
  const n = wA * hA;
  const alignedB = wA === wB && hA === hB ? mapB : resampleSaliencyMap(mapB, wB, hB, wA, hA);
  const diffMap = new Float32Array(n);

  let sumA = 0;
  let sumB = 0;
  let sumAbs = 0;
  let maxGain = 0;
  let maxLoss = 0;
  let gainCount = 0;
  let lossCount = 0;

  for (let i = 0; i < n; i++) {
    const a = mapA[i];
    const b = alignedB[i];
    const d = b - a;
    diffMap[i] = d;
    sumA += a;
    sumB += b;
    sumAbs += d >= 0 ? d : -d;

    if (d > maxGain) maxGain = d;
    if (-d > maxLoss) maxLoss = -d;
    if (d >= shiftThreshold) gainCount++;
    else if (d <= -shiftThreshold) lossCount++;
  }

  const meanA = n > 0 ? sumA / n : 0;
  const meanB = n > 0 ? sumB / n : 0;

  let cov = 0;
  let varA = 0;
  let varB = 0;
  for (let i = 0; i < n; i++) {
    const da = mapA[i] - meanA;
    const db = alignedB[i] - meanB;
    cov += da * db;
    varA += da * da;
    varB += db * db;
  }

  const denom = Math.sqrt(varA * varB);
  const correlation =
    denom > 1e-12
      ? Math.max(-1, Math.min(1, cov / denom))
      : sumAbs < 1e-9
      ? 1
      : 0;

  return {
    width: wA,
    height: hA,
    diffMap,
    correlation: Number(correlation.toFixed(3)),
    meanAbsShift: n > 0 ? Number((sumAbs / n).toFixed(4)) : 0,
    maxGain: Number(maxGain.toFixed(3)),
    maxLoss: Number(maxLoss.toFixed(3)),
    gainAreaPct: n > 0 ? Number(((gainCount / n) * 100).toFixed(1)) : 0,
    lossAreaPct: n > 0 ? Number(((lossCount / n) * 100).toFixed(1)) : 0,
  };
}

/**
 * Renders a diverging spatial difference heatmap (Version B - Version A) over a dimmed base frame:
 * - Emerald / Cyan (+Delta): Regions where Version B gained attention over Version A
 * - Rose / Coral (-Delta): Regions where Version B lost attention compared to Version A
 */
export function renderAttentionDiffRGBA(
  baseRgba: Uint8ClampedArray,
  diffMap: Float32Array,
  width: number,
  height: number,
  options: {
    opacity?: number;
    threshold?: number;
    darkenBase?: number;
  } = {}
): Uint8ClampedArray {
  const { opacity = 0.85, threshold = 0.05, darkenBase = 0.45 } = options;
  const n = width * height;
  const out = new Uint8ClampedArray(n * 4);
  const dim = 1.0 - darkenBase;
  const invSpan = 1.0 / Math.max(0.05, 0.75 - threshold);

  // Precompute 256-entry gain (emerald-cyan) and loss (rose-amber) ramps
  const gainR = new Float32Array(256);
  const gainG = new Float32Array(256);
  const gainB = new Float32Array(256);
  const lossR = new Float32Array(256);
  const lossG = new Float32Array(256);
  const lossB = new Float32Array(256);
  const alphaLut = new Float32Array(256);
  const invAlphaLut = new Float32Array(256);

  for (let k = 0; k < 256; k++) {
    const t = k / 255;
    const alpha = Math.min(1.0, opacity * Math.pow(t, 0.65));
    alphaLut[k] = alpha;
    invAlphaLut[k] = (1.0 - alpha) * dim;

    // Gain: deep teal (#0d9488) -> bright emerald (#10b981) -> luminous mint (#6ee7b7)
    const gr = t < 0.5 ? 13 + (16 - 13) * (t * 2) : 16 + (110 - 16) * ((t - 0.5) * 2);
    const gg = t < 0.5 ? 148 + (185 - 148) * (t * 2) : 185 + (231 - 185) * ((t - 0.5) * 2);
    const gb = t < 0.5 ? 136 + (129 - 136) * (t * 2) : 129 + (183 - 129) * ((t - 0.5) * 2);
    gainR[k] = gr * alpha;
    gainG[k] = gg * alpha;
    gainB[k] = gb * alpha;

    // Loss: crimson (#be123c) -> rose (#f43f5e) -> warm coral (#fda4af)
    const lr = t < 0.5 ? 190 + (244 - 190) * (t * 2) : 244 + (253 - 244) * ((t - 0.5) * 2);
    const lg = t < 0.5 ? 18 + (63 - 18) * (t * 2) : 63 + (164 - 63) * ((t - 0.5) * 2);
    const lb = t < 0.5 ? 60 + (94 - 60) * (t * 2) : 94 + (175 - 94) * ((t - 0.5) * 2);
    lossR[k] = lr * alpha;
    lossG[k] = lg * alpha;
    lossB[k] = lb * alpha;
  }

  for (let i = 0; i < n; i++) {
    const idx4 = i << 2;
    const r0 = baseRgba[idx4];
    const g0 = baseRgba[idx4 + 1];
    const b0 = baseRgba[idx4 + 2];
    const d = diffMap[i];
    const absD = d >= 0 ? d : -d;

    if (absD <= threshold) {
      out[idx4] = (r0 * dim + 0.5) | 0;
      out[idx4 + 1] = (g0 * dim + 0.5) | 0;
      out[idx4 + 2] = (b0 * dim + 0.5) | 0;
      out[idx4 + 3] = 255;
    } else {
      const k = Math.min(255, ((absD - threshold) * invSpan * 255) | 0);
      const inv = invAlphaLut[k];
      if (d > 0) {
        out[idx4] = (r0 * inv + gainR[k] + 0.5) | 0;
        out[idx4 + 1] = (g0 * inv + gainG[k] + 0.5) | 0;
        out[idx4 + 2] = (b0 * inv + gainB[k] + 0.5) | 0;
      } else {
        out[idx4] = (r0 * inv + lossR[k] + 0.5) | 0;
        out[idx4 + 1] = (g0 * inv + lossG[k] + 0.5) | 0;
        out[idx4 + 2] = (b0 * inv + lossB[k] + 0.5) | 0;
      }
      out[idx4 + 3] = 255;
    }
  }

  return out;
}
