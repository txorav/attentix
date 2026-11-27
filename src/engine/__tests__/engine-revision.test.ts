import { describe, it, expect } from 'vitest';
import { calculateAOIMetrics } from '../aoi-calculator';
import { computeFastQuantiles } from '../saliency-engine';
import { hashImageBuffer } from '../saliency-client';
import { renderAttentionHeatmapRGBA, buildColormapLUT } from '../saliency-core.mjs';

describe('Revised Engine Performance & Accuracy Invariants', () => {
  it('computes O(1) SAT AOI metrics identically to exact brute-force integration', () => {
    const w = 120;
    const h = 80;
    const map = new Float32Array(w * h);
    let total = 0;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const val = ((x * 7 + y * 13) % 97) / 97;
        map[y * w + x] = val;
        total += val;
      }
    }

    const boxes = [
      { x: 0, y: 0, width: 30, height: 25 },
      { x: 40, y: 20, width: 50, height: 40 },
      { x: 10, y: 50, width: 110, height: 30 },
    ];

    for (const box of boxes) {
      let exactBoxSum = 0;
      for (let y = box.y; y < box.y + box.height; y++) {
        for (let x = box.x; x < box.x + box.width; x++) {
          exactBoxSum += map[y * w + x];
        }
      }
      const expectedShare = Number(((exactBoxSum / total) * 100).toFixed(1));
      const res = calculateAOIMetrics(box, map, w, h, []);
      expect(res.shareOfAttention).toBe(expectedShare);
      expect(res.meanSaliency).toBeCloseTo(exactBoxSum / (box.width * box.height), 3);
    }
  });

  it('computes O(N) histogram quantiles within 1e-3 of exact sorted quantiles on large buffers', () => {
    const n = 200 * 200; // > 16,384 threshold
    const map = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      // Non-uniform distribution in [0, 1]
      const t = i / (n - 1);
      map[i] = t * t;
    }

    const fast = computeFastQuantiles(map);
    const sorted = new Float32Array(map).sort();
    const exact = (p: number) => sorted[Math.min(n - 1, Math.floor(p * n))];

    expect(Math.abs(fast.p50 - exact(0.5))).toBeLessThan(1e-3);
    expect(Math.abs(fast.p75 - exact(0.75))).toBeLessThan(1e-3);
    expect(Math.abs(fast.p90 - exact(0.9))).toBeLessThan(1e-3);
    expect(Math.abs(fast.p95 - exact(0.95))).toBeLessThan(1e-3);
    expect(Math.abs(fast.p99 - exact(0.99))).toBeLessThan(1e-3);
    expect(fast.max).toBeCloseTo(1.0, 4);
  });

  it('fingerprints RGBA buffers deterministically and distinguishes changes', () => {
    const a = new Uint8ClampedArray(64 * 64 * 4).fill(120);
    const b = new Uint8ClampedArray(64 * 64 * 4).fill(120);
    const c = new Uint8ClampedArray(64 * 64 * 4).fill(120);
    c[0] = 250;

    expect(hashImageBuffer(a, 64, 64)).toBe(hashImageBuffer(b, 64, 64));
    expect(hashImageBuffer(a, 64, 64)).not.toBe(hashImageBuffer(c, 64, 64));
  });

  it('renders heatmap and fog_of_war with memoized LUTs including magma', () => {
    const lut1 = buildColormapLUT('magma');
    const lut2 = buildColormapLUT('magma');
    expect(lut1).toBe(lut2); // Memoized reference equality

    const w = 32;
    const h = 32;
    const base = new Uint8ClampedArray(w * h * 4).fill(200);
    const sal = new Float32Array(w * h);
    for (let i = 0; i < sal.length; i++) sal[i] = i / (sal.length - 1);

    const heatOut = renderAttentionHeatmapRGBA(base, sal, w, h, {
      mode: 'heatmap',
      colormap: 'magma',
      opacity: 0.8,
      threshold: 0.15,
      showContours: true,
    });
    expect(heatOut.length).toBe(w * h * 4);
    expect(heatOut[3]).toBe(255);

    const fogOut = renderAttentionHeatmapRGBA(base, sal, w, h, {
      mode: 'fog_of_war',
      threshold: 0.25,
    });
    expect(fogOut.length).toBe(w * h * 4);
    // Low-salience pixel dimmed (~20), high-salience pixel bright (~200)
    expect(fogOut[0]).toBeLessThan(40);
    expect(fogOut[(w * h - 1) * 4]).toBeGreaterThan(180);
  });
});
