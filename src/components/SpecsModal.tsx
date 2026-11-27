import React from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { Separator } from '@/components/ui/separator';
import { ShieldCheck } from 'lucide-react';

interface SpecsModalProps {
  open: boolean;
  onClose: () => void;
}

const FACTORS = [
  {
    code: 'I',
    name: 'Luminance Center-Surround',
    kind: 'Dense',
    desc: 'Multi-scale across-scale difference |G_c^L* - G_s^L*| across scales c ∈ {2,3,4}, s = c+δ, normalized with Itti peak normalization.',
  },
  {
    code: 'C',
    name: 'Opponent Color Contrast',
    kind: 'Dense',
    desc: 'Red-Green a* and Blue-Yellow b* opponent center-surround combined with local CIEDE2000 ΔE surround distance.',
  },
  {
    code: 'O',
    name: 'Gabor Orientation Energy',
    kind: 'Dense',
    desc: 'Gabor wavelets across 4 orientations (0°, 45°, 90°, 135°): pop-out occurs where edge angle deviates from local texture.',
  },
  {
    code: 'SR',
    name: 'Spectral Residual',
    kind: 'Radix-2 FFT',
    desc: 'Global surprise in the 2D frequency domain from the log-amplitude residual R(f) = log A(f) - h_3 * log A(f).',
  },
  {
    code: 'U',
    name: 'Color Rarity & Uniqueness',
    kind: '384 Lab Bins',
    desc: 'Self-information -log P(b(x)) across 384 quantized CIE L*a*b* bins with background border discounting.',
  },
  {
    code: 'P',
    name: 'Chroma Pop-Out',
    kind: 'Surround Ring',
    desc: 'Relative chroma difference |C(x) - C̄_ring| / (C̄_ring + ε) gated by a sigmoid to suppress near-gray noise.',
  },
  {
    code: 'CL',
    name: 'Size-Tuned Cluster Mass',
    kind: 'Object Sparse',
    desc: 'Connected components weighted by log-normal size tuning, circular compactness 4πA/P², and surround contrast ΔE.',
  },
  {
    code: 'T',
    name: 'Typographic Text Ribbons',
    kind: 'Object Sparse',
    desc: 'Dual stroke sign-reversal, outline font gap-bridging, continuous contrast gate, and cap-height scaling.',
  },
  {
    code: 'FA',
    name: 'Facial & Skin Validation',
    kind: 'Object Sparse',
    desc: 'Bi-modal face detector combining YCbCr chrominance and luminance structure while rejecting untextured rectangles.',
  },
  {
    code: 'L',
    name: 'Learned Neural Stream',
    kind: 'ONNX Runtime',
    desc: 'Pretrained deep saliency stream fused with calibrated vision-science channels for UI, web, and poster layouts.',
  },
];

const TIERS = [
  {
    name: 'Low (Pure Math)',
    spec: '1 Core · 0 MB VRAM',
    desc: '100% deterministic closed-form mathematical pipeline (w_L = 0) computing all 11 vision science channels with zero neural weights.',
  },
  {
    name: 'Fast (Distilled MobileNetV3)',
    spec: '2 Threads · 1 Pass',
    desc: 'Lightweight student model running a single-scale forward pass (384×288) at 84.2% AUC for sub-15ms mobile and live scrubbing.',
  },
  {
    name: 'Medium (Standard Neural)',
    spec: '4 Threads · 1 Pass + Edge',
    desc: 'Balanced convolutional architecture (90.8% AUC) using 4 SIMD threads and Sobel edge-guided alignment at 640px working width.',
  },
  {
    name: 'High (Hybrid Standard)',
    spec: '8 Threads · 2 Foveal Passes',
    desc: 'Reference ASPP architecture (95.2% AUC) with 2-pass foveal refinement blending global context and hotspot crops.',
  },
  {
    name: 'Max (Deep Ensemble)',
    spec: 'All Cores · 3 Passes',
    desc: 'Multi-scale contextual pyramid (96.5% AUC): global context, 70% central zoom, and targeted micro-affordance pass.',
  },
  {
    name: 'Ultra (Peak Ensemble)',
    spec: 'Full Saturation · 5 Passes',
    desc: 'Maximum fidelity (97.8% AUC, 1024px grid) combining 1 global pass and 4 overlapping foveal quadrants.',
  },
];

export const SpecsModal: React.FC<SpecsModalProps> = ({ open, onClose }) => {
  return (
    <Dialog open={open} onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogContent className="w-[calc(100vw-1.5rem)] sm:max-w-4xl max-h-[88dvh] flex flex-col p-5 sm:p-6 gap-4">
        <DialogHeader>
          <DialogTitle className="text-base sm:text-lg font-semibold">
            Mathematical Model of Visual Attention
          </DialogTitle>
          <DialogDescription className="text-xs leading-relaxed">
            Deterministic visual attention model predicting spatial fixation probability from contrast, color opponency, rarity, size-tuning, typography, faces, and spatial priors.
          </DialogDescription>
        </DialogHeader>

        <Tabs defaultValue="master_equation" className="flex-1 min-h-0 flex flex-col">
          <div className="overflow-x-auto no-scrollbar -mx-1 px-1 pb-1 shrink-0">
            <TabsList className="inline-flex w-max sm:grid sm:w-full sm:grid-cols-6 h-9">
              <TabsTrigger value="master_equation" className="text-xs whitespace-nowrap">
                Master Formula
              </TabsTrigger>
              <TabsTrigger value="factors" className="text-xs whitespace-nowrap">
                Factor Maps
              </TabsTrigger>
              <TabsTrigger value="hardware_tiers" className="text-xs whitespace-nowrap">
                Model Tiers
              </TabsTrigger>
              <TabsTrigger value="normalization" className="text-xs whitespace-nowrap">
                Normalization
              </TabsTrigger>
              <TabsTrigger value="derived" className="text-xs whitespace-nowrap">
                Scanpath & AOIs
              </TabsTrigger>
              <TabsTrigger value="fitting_limits" className="text-xs whitespace-nowrap">
                Invariants
              </TabsTrigger>
            </TabsList>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto mt-3 pr-1">
            {/* 1. Master Formula */}
            <TabsContent value="master_equation" className="mt-0 space-y-5 text-xs">
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-sm font-semibold text-foreground">Zero-Sum Attention Softmax</h4>
                  <span className="text-xs font-mono text-muted-foreground">Categorical pixel density</span>
                </div>

                <div className="rounded-lg border border-border bg-muted/50 p-4 font-mono text-xs leading-relaxed space-y-2 overflow-x-auto">
                  <div className="text-foreground">
                    <strong>s(x)</strong> = ∑_(k∈𝒦) w_k Φ_k(x) + ∑_((k,l)∈𝒫) w_kl Φ_k(x) Φ_l(x) + w_c CB(x) + w_r RP(x) + log r(x)
                  </div>
                  <div className="text-primary">
                    <strong>p(x | I, c)</strong> = exp(s̃(x)) / ∑_y exp(s̃(y)), &nbsp; where s̃ = G_σ_f * s
                  </div>
                </div>

                <div className="space-y-2 text-muted-foreground leading-relaxed">
                  <p>
                    <strong className="text-foreground">Attention is Zero-Sum:</strong> The density{' '}
                    <code className="font-mono text-foreground">p(x)</code> integrates to{' '}
                    <code className="font-mono text-foreground">1.0</code> across the canvas. Amplifying one region draws proportional attention share from competing regions.
                  </p>
                  <p>
                    <strong className="text-foreground">Foveal Cooperation:</strong> Score{' '}
                    <code className="font-mono text-foreground">s</code> is convolved with a Gaussian kernel{' '}
                    <code className="font-mono text-foreground">G_σ_f</code> (≈ 1° visual angle) before softmax exponentiation so nearby pixels reinforce one another.
                  </p>
                </div>
              </div>

              <Separator />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                <div className="space-y-2">
                  <h5 className="text-xs font-semibold text-foreground">Core Properties</h5>
                  <ul className="space-y-1.5 text-muted-foreground list-disc list-inside leading-relaxed">
                    <li>Non-negative main weights (<code className="font-mono">w_k ≥ 0</code>) enforce monotonic conspicuity.</li>
                    <li>No arbitrary intercept: relative score differences dictate probability ratios.</li>
                    <li>Linear-light conversion removes sRGB gamma before CIE L*a*b* projection.</li>
                  </ul>
                </div>

                <div className="space-y-2">
                  <h5 className="text-xs font-semibold text-foreground">Temperature & Scale (τ)</h5>
                  <p className="text-muted-foreground leading-relaxed">
                    Scaling feature weights operates identically to softmax temperature <code className="font-mono">τ</code>. Lower temperature sharpens focus onto dominant UI affordances, matching empirical human fixation concentration.
                  </p>
                </div>
              </div>
            </TabsContent>

            {/* 2. Factor Maps */}
            <TabsContent value="factors" className="mt-0">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-4">
                {FACTORS.map((f) => (
                  <div key={f.code} className="pb-3 border-b border-border/70 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-foreground">
                        <span className="font-mono text-primary mr-1.5">{f.code}</span>
                        {f.name}
                      </span>
                      <span className="text-[11px] font-mono text-muted-foreground shrink-0">{f.kind}</span>
                    </div>
                    <p className="text-xs text-muted-foreground leading-relaxed">{f.desc}</p>
                  </div>
                ))}
              </div>
            </TabsContent>

            {/* 3. Model Tiers */}
            <TabsContent value="hardware_tiers" className="mt-0 space-y-4">
              <p className="text-xs text-muted-foreground leading-relaxed">
                Each model tier scales host compute progressively — adjusting thread concurrency, working grid resolution, and multi-pass foveal refinement to balance latency and AUC accuracy.
              </p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-4">
                {TIERS.map((tier) => (
                  <div key={tier.name} className="pb-3 border-b border-border/70 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-foreground">{tier.name}</span>
                      <span className="text-[11px] font-mono text-muted-foreground shrink-0">{tier.spec}</span>
                    </div>
                    <p className="text-xs text-muted-foreground leading-relaxed">{tier.desc}</p>
                  </div>
                ))}
              </div>
            </TabsContent>

            {/* 4. Normalization & Priors */}
            <TabsContent value="normalization" className="mt-0 space-y-5 text-xs">
              <div className="space-y-2.5">
                <h4 className="text-sm font-semibold text-foreground">Robust Z-Score & Flat-Image Guard</h4>
                <div className="rounded-lg border border-border bg-muted/50 p-3 font-mono text-xs text-primary overflow-x-auto">
                  z_k(x) = (F_k(x) - med(F_k)) / (1.4826 · MAD(F_k) + ε), &nbsp; Φ_k(x) = clip(z_k(x) / z_max, 0, 1)
                </div>
                <p className="text-muted-foreground leading-relaxed">
                  If <code className="font-mono text-foreground">MAD(F_k) &lt; ε_f</code> or{' '}
                  <code className="font-mono text-foreground">p99 - p1 &lt; Δ_min</code>, the factor zeros out so uniform canvases produce a flat uniform distribution (<code className="font-mono">lowInformation = true</code>). Sparse object factors (<code className="font-mono">CL, T, FA, S</code>) remain bounded in [0, 1] directly.
                </p>
              </div>

              <Separator />

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
                <div className="space-y-1.5">
                  <h5 className="font-semibold text-foreground">Center Bias (CB)</h5>
                  <div className="font-mono text-[11px] text-primary">
                    -0.5 · [((u-μ_u)/σ_u)² + ((v-μ_v)/σ_v)²]
                  </div>
                  <p className="text-muted-foreground leading-relaxed">
                    Anisotropic 2D Gaussian log-prior fitted to empirical viewing geometry.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <h5 className="font-semibold text-foreground">Reading Prior (RP)</h5>
                  <div className="font-mono text-[11px] text-primary">-(v / τ_v) - (u_d / τ_u)</div>
                  <p className="text-muted-foreground leading-relaxed">
                    Log-exponential decay from top-left (LTR) or top-right (RTL) reading origin.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <h5 className="font-semibold text-foreground">Repetition Suppression</h5>
                  <div className="font-mono text-[11px] text-primary">r_n = max(r_min, n^(-α))</div>
                  <p className="text-muted-foreground leading-relaxed">
                    Groups of 3+ repeating elements grow attention sublinearly without arbitrary exemption.
                  </p>
                </div>
              </div>
            </TabsContent>

            {/* 5. Scanpath & AOIs */}
            <TabsContent value="derived" className="mt-0 space-y-5 text-xs">
              <div className="space-y-2.5">
                <h4 className="text-sm font-semibold text-foreground">Predicted Scanpath & Saccade Penalty</h4>
                <div className="rounded-lg border border-border bg-muted/50 p-3 font-mono text-xs text-primary space-y-1 overflow-x-auto">
                  <div>x_t = argmax_x [ U_(t-1)(x) · exp(-||x - x_(t-1)||² / (2 σ_sac²)) ]</div>
                  <div>U_t(x) = U_(t-1)(x) · [ 1 - η · exp(-||x - x_t||² / (2 σ_ior²)) ]</div>
                </div>
                <p className="text-muted-foreground leading-relaxed">
                  Saccadic foraging combines Inhibition of Return (IOR) with a distance penalty (<code className="font-mono">σ_sac = 0.22 · max(W, H)</code>) and halts when residual salience drops below 15% of the initial peak.
                </p>
              </div>

              <Separator />

              <div className="space-y-2.5">
                <h4 className="text-sm font-semibold text-foreground">AOI Hysteresis & Valley-Depth Merging</h4>
                <div className="rounded-lg border border-border bg-muted/50 p-3 font-mono text-xs text-primary">
                  valleyFloor = max(thLow, peak · 0.60)
                </div>
                <p className="text-muted-foreground leading-relaxed">
                  Adjacent peaks merge only if the connecting saddle stays above 60% of peak height, preventing distinct buttons, headlines, and navigation items from collapsing into monolithic blobs.
                </p>
              </div>
            </TabsContent>

            {/* 6. Invariants & Scope */}
            <TabsContent value="fitting_limits" className="mt-0 space-y-5 text-xs">
              <div className="space-y-2.5">
                <h4 className="text-sm font-semibold text-foreground">Convex Maximum-Likelihood Calibration</h4>
                <div className="rounded-lg border border-border bg-muted/50 p-3 font-mono text-xs text-primary overflow-x-auto">
                  ∇_w ℒ = (1 / ∑ n_m) ∑_m n_m (𝔼_p_m[φ] - φ̄_m^fix) + 2λ w
                </div>
                <p className="text-muted-foreground leading-relaxed">
                  Solved via projected L-BFGS enforcing non-negative main weights so expected feature values under predicted attention match empirical human fixations.
                </p>
              </div>

              <Separator />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                <div className="space-y-2">
                  <h5 className="font-semibold text-foreground">Verified Invariants</h5>
                  <ul className="list-disc list-inside space-y-1.5 text-muted-foreground leading-relaxed">
                    <li>Strict probability normalization: ∑ p(x) = 1.0 and p ≥ 0.</li>
                    <li>Flat-image guard: uniform inputs stay within max p / mean p ≤ 1.05.</li>
                    <li>Deterministic execution: identical RGBA buffers yield identical tensors.</li>
                  </ul>
                </div>

                <div className="space-y-2">
                  <h5 className="font-semibold text-foreground">Scope & Interpretation</h5>
                  <p className="text-muted-foreground leading-relaxed">
                    Predicted attention share estimates pre-attentive visual conspicuity during free-viewing windows (1s–60s). It is not a direct conversion or click-through predictor and complements task-driven user testing.
                  </p>
                </div>
              </div>
            </TabsContent>
          </div>
        </Tabs>

        <Separator />

        <DialogFooter className="flex-row items-center justify-between gap-3 sm:justify-between">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <ShieldCheck className="h-4 w-4 text-primary shrink-0" />
            <span className="truncate">100% client-side execution · Zero image data leaves browser</span>
          </div>
          <Button onClick={onClose} variant="secondary" size="sm" className="shrink-0">
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
