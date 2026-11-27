import React, { useState } from 'react';
import { AOIRegion, DomainPreset, SaliencyTensorResult } from '@/types/studio';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { Download, Copy, Check, Camera, FileSpreadsheet } from 'lucide-react';
import { toast } from 'sonner';

interface StudioExportModalProps {
  open: boolean;
  onClose: () => void;
  analysis: SaliencyTensorResult | null;
  aois: AOIRegion[];
  domainPreset: DomainPreset;
  activeAssetTitle: string;
}

export const StudioExportModal: React.FC<StudioExportModalProps> = ({
  open,
  onClose,
  analysis,
  aois,
  domainPreset,
  activeAssetTitle,
}) => {
  const [copied, setCopied] = useState(false);

  if (!analysis) {
    return (
      <Dialog open={open} onOpenChange={(isOpen) => !isOpen && onClose()}>
        <DialogContent className="w-[calc(100vw-2rem)] sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Export Report</DialogTitle>
            <DialogDescription>
              Run a saliency analysis first to export JSON telemetry, AOI tables, or rendered PNG heatmaps.
            </DialogDescription>
          </DialogHeader>
        </DialogContent>
      </Dialog>
    );
  }

  const exportPayload = {
    engineVersion: analysis.engineVersion || '2.0.0',
    configHash: analysis.configHash || 'v2-calibrated-logistic-202611',
    mode: analysis.mode || domainPreset,
    assetTitle: activeAssetTitle,
    timestamp: new Date().toISOString(),
    image: analysis.image || {
      w: analysis.width,
      h: analysis.height,
      workW: analysis.width,
      workH: analysis.height,
      ppd: Math.round(Math.max(analysis.width, analysis.height) * 0.025),
    },
    channelValid: analysis.channelValid || {
      I: true,
      C: true,
      O: true,
      SR: true,
      FT: true,
      U: true,
      P: true,
      CL: true,
      T: true,
      FA: false,
      S: true,
      L: false,
    },
    metrics: analysis.metrics || {
      focusScore: Number((analysis.clarityScore / 100).toFixed(2)),
      entropy: 0.0,
      top5pctMass: 0.0,
    },
    load: analysis.load || {
      color: { value: analysis.colorLoadScore ?? 0, terms: {} },
      shape: { value: analysis.shapeLoadScore ?? 0, terms: {} },
      text: { value: analysis.textLoadScore ?? 0, terms: {} },
      total: analysis.cognitiveLoadScore ?? 0,
    },
    clarity: analysis.clarity || {
      value: analysis.clarityScore ?? 0,
      terms: {},
    },
    aoi:
      analysis.aoi && analysis.aoi.length > 0
        ? analysis.aoi
        : aois.map((a, i) => ({
            id: a.id,
            bbox: [a.x, a.y, a.width, a.height],
            share: Number((a.shareOfAttention / 100).toFixed(2)),
            peak: a.noticeability,
            dominant: a.dominant || ['I', 'CL'],
            rank: i + 1,
          })),
    scanpath:
      analysis.scanpath && analysis.scanpath.length > 0
        ? analysis.scanpath
        : analysis.fixations.map((f) => ({
            x: f.x,
            y: f.y,
            order: f.order,
            dwellMs: f.dwellMs,
            ttffMs: f.ttffMs,
          })),
    warnings: analysis.warnings || [],
    quantiles: analysis.quantiles,
  };

  const jsonString = JSON.stringify(exportPayload, null, 2);

  const fallbackCopy = () => {
    try {
      const textArea = document.createElement('textarea');
      textArea.value = jsonString;
      textArea.style.position = 'fixed';
      textArea.style.opacity = '0';
      document.body.appendChild(textArea);
      textArea.focus();
      textArea.select();
      document.execCommand('copy');
      document.body.removeChild(textArea);
      setCopied(true);
      toast.success('JSON copied to clipboard');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error('Failed to copy to clipboard');
    }
  };

  const handleCopy = () => {
    if (navigator?.clipboard?.writeText) {
      navigator.clipboard.writeText(jsonString).then(
        () => {
          setCopied(true);
          toast.success('JSON copied to clipboard');
          setTimeout(() => setCopied(false), 2000);
        },
        () => fallbackCopy()
      );
    } else {
      fallbackCopy();
    }
  };

  const handleDownloadJSON = () => {
    const blob = new Blob([jsonString], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `attentix_telemetry_${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success('Downloaded JSON report');
  };

  const handleDownloadCSV = () => {
    const headers = 'ID,Label,X,Y,Width,Height,Attention_Share_Pct,Noticeability_Lift,TTFF_Ms,Semantic_Tag\n';
    const rows = aois
      .map(
        (a) =>
          `"${a.id}","${a.label.replace(/"/g, '""')}",${a.x},${a.y},${a.width},${a.height},${a.shareOfAttention},${a.noticeability},${a.ttffMs ?? ''},"${a.semanticTag || ''}"`
      )
      .join('\n');

    const blob = new Blob([headers + rows], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `attentix_aois_${Date.now()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success('Downloaded AOI CSV table');
  };

  const handleDownloadPNG = () => {
    const canvas = document.getElementById('attentix-viewport-canvas') as HTMLCanvasElement;
    if (!canvas) {
      toast.error('Switch to Canvas view to export PNG');
      return;
    }
    try {
      const url = canvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = url;
      a.download = `attentix_composite_${Date.now()}.png`;
      a.click();
      toast.success('Downloaded high-resolution PNG');
    } catch {
      toast.error('Failed to export PNG');
    }
  };

  return (
    <Dialog open={open} onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogContent className="w-[calc(100vw-2rem)] sm:max-w-2xl max-h-[88dvh] flex flex-col p-5 sm:p-6 gap-4">
        <DialogHeader>
          <DialogTitle className="text-base font-semibold">Export Analysis Report</DialogTitle>
          <DialogDescription className="text-xs flex flex-wrap items-center gap-1.5">
            <span>{activeAssetTitle}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {analysis.width}×{analysis.height}
            </span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{aois.length} AOIs</span>
          </DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
          <Button onClick={handleDownloadJSON} size="sm" className="h-10 sm:h-9 gap-1.5">
            <Download className="h-3.5 w-3.5" />
            <span>Download JSON</span>
          </Button>
          <Button onClick={handleDownloadPNG} variant="outline" size="sm" className="h-10 sm:h-9 gap-1.5">
            <Camera className="h-3.5 w-3.5" />
            <span>Export PNG</span>
          </Button>
          <Button onClick={handleDownloadCSV} variant="outline" size="sm" className="h-10 sm:h-9 gap-1.5">
            <FileSpreadsheet className="h-3.5 w-3.5" />
            <span>AOI CSV</span>
          </Button>
          <Button onClick={handleCopy} variant="secondary" size="sm" className="h-10 sm:h-9 gap-1.5 sm:ml-auto">
            {copied ? <Check className="h-3.5 w-3.5 text-primary" /> : <Copy className="h-3.5 w-3.5" />}
            <span>{copied ? 'Copied' : 'Copy JSON'}</span>
          </Button>
        </div>

        <Separator />

        <div className="flex-1 min-h-0 overflow-y-auto rounded-lg border border-border bg-muted/40 p-4 font-mono text-[11px] text-foreground/90 select-all leading-relaxed tabular-nums">
          <pre className="whitespace-pre-wrap break-words">{jsonString}</pre>
        </div>
      </DialogContent>
    </Dialog>
  );
};
