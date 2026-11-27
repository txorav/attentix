import { describe, it, expect } from 'vitest';
import {
  computeSaliencyDiff,
  renderAttentionDiffRGBA,
  hydrateSaliencyMap,
} from '../saliency-diff';

describe('Saliency Diff Engine (Split-Screen Compare Mode)', () => {
  it('computes exact zero diff and correlation 1.0 for identical heatmaps', () => {
    const w = 40;
    const h = 30;
    const map = new Float32Array(w * h);
    for (let i = 0; i < map.length; i++) map[i] = (i % 19) / 19;

    const diff = computeSaliencyDiff(map, w, h, map, w, h);
    expect(diff.correlation).toBeCloseTo(1.0, 3);
    expect(diff.meanAbsShift).toBe(0);
    expect(diff.maxGain).toBe(0);
    expect(diff.maxLoss).toBe(0);
    expect(diff.gainAreaPct).toBe(0);
    expect(diff.lossAreaPct).toBe(0);
  });

  it('detects gains, losses, and negative correlation on inverted distributions', () => {
    const w = 20;
    const h = 20;
    const mapA = new Float32Array(w * h);
    const mapB = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const left = x < 10 ? 0.9 : 0.1;
        mapA[y * w + x] = left;
        mapB[y * w + x] = 1.0 - left;
      }
    }

    const diff = computeSaliencyDiff(mapA, w, h, mapB, w, h);
    expect(diff.correlation).toBeCloseTo(-1.0, 2);
    expect(diff.maxGain).toBeCloseTo(0.8, 2);
    expect(diff.maxLoss).toBeCloseTo(0.8, 2);
    expect(diff.gainAreaPct).toBeCloseTo(50.0, 1);
    expect(diff.lossAreaPct).toBeCloseTo(50.0, 1);
  });

  it('bilinearly aligns different image dimensions cleanly', () => {
    const mapA = new Float32Array(40 * 20).fill(0.2);
    const mapB = new Float32Array(80 * 40).fill(0.7);
    const diff = computeSaliencyDiff(mapA, 40, 20, mapB, 80, 40);
    expect(diff.width).toBe(40);
    expect(diff.height).toBe(20);
    expect(diff.diffMap.length).toBe(800);
    expect(diff.maxGain).toBeCloseTo(0.5, 2);
  });

  it('renders diverging gain (emerald) and loss (rose) channels in renderAttentionDiffRGBA', () => {
    const w = 4;
    const h = 1;
    const base = new Uint8ClampedArray(w * h * 4).fill(120);
    const diffMap = new Float32Array([0.0, 0.65, -0.65, 0.01]);
    const rgba = renderAttentionDiffRGBA(base, diffMap, w, h, { opacity: 0.9, threshold: 0.05 });

    // Pixel 1 (gain): green channel dominates red
    expect(rgba[1 * 4 + 1]).toBeGreaterThan(rgba[1 * 4]);
    // Pixel 2 (loss): red channel dominates green
    expect(rgba[2 * 4]).toBeGreaterThan(rgba[2 * 4 + 1]);
    // Pixel 0 (no shift): neutral dimmed gray
    expect(rgba[0]).toBe(rgba[1]);
    expect(rgba[3]).toBe(255);
  });

  it('hydrates Float32Array from plain JSON objects and arrays safely', () => {
    const arr = hydrateSaliencyMap([0.1, 0.5, 0.9], 3);
    expect(arr).toBeInstanceOf(Float32Array);
    expect(arr?.[1]).toBeCloseTo(0.5, 4);

    const obj = hydrateSaliencyMap({ '0': 0.2, '1': 0.8 }, 2);
    expect(obj).toBeInstanceOf(Float32Array);
    expect(obj?.[1]).toBeCloseTo(0.8, 4);

    expect(hydrateSaliencyMap(null, 4)).toBeNull();
  });
});
