import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ViewportMode } from '@/types/studio';
import { PROCEDURAL_STUDIO_SAMPLES } from '@/data/procedural-samples';
import {
  Upload,
  AlertCircle,
  Image as ImageIcon,
  Globe,
  Monitor,
  Tablet,
  Smartphone,
  Loader2,
  LayoutGrid,
  ClipboardPaste,
} from 'lucide-react';
import { toast } from 'sonner';

interface StudioUploadModalProps {
  open: boolean;
  onClose: () => void;
  onLoadImage: (img: HTMLImageElement, filename: string) => void;
  onCaptureUrl?: (url: string, viewport: ViewportMode) => Promise<void> | void;
  isCapturingUrl?: boolean;
  onSelectProceduralSample?: (sampleId: string) => void;
  defaultTab?: 'upload' | 'url' | 'samples';
}

export const StudioUploadModal: React.FC<StudioUploadModalProps> = ({
  open,
  onClose,
  onLoadImage,
  onCaptureUrl,
  isCapturingUrl = false,
  onSelectProceduralSample,
  defaultTab = 'upload',
}) => {
  const [dragActive, setDragActive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [urlInput, setUrlInput] = useState('');
  const [viewport, setViewport] = useState<ViewportMode>('desktop');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const processFile = useCallback(
    (file: File) => {
      setError(null);
      const validTypes = ['image/png', 'image/jpeg', 'image/webp', 'image/avif', 'image/svg+xml'];
      if (!validTypes.includes(file.type)) {
        setError(`Unsupported format (${file.type || 'unknown'}). Upload PNG, JPG, WEBP, AVIF, or SVG.`);
        return;
      }

      if (file.size > 25 * 1024 * 1024) {
        setError('File size exceeds the 25 MB limit.');
        return;
      }

      const reader = new FileReader();
      reader.onload = (e) => {
        const dataUrl = e.target?.result as string;
        const img = new Image();
        img.onload = () => {
          onLoadImage(img, file.name);
          toast.success(`Loaded "${file.name}"`);
          onClose();
        };
        img.onerror = () => {
          setError('Failed to decode image data.');
        };
        img.src = dataUrl;
      };
      reader.onerror = () => {
        setError('Failed to read file from disk.');
      };
      reader.readAsDataURL(file);
    },
    [onLoadImage, onClose]
  );

  // Global clipboard paste listener when modal is open
  useEffect(() => {
    if (!open) return;

    const handlePaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;

      for (let i = 0; i < items.length; i++) {
        if (items[i].type.startsWith('image/')) {
          const file = items[i].getAsFile();
          if (file) {
            processFile(file);
            return;
          }
        }
      }
    };

    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [open, processFile]);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      processFile(e.dataTransfer.files[0]);
    }
  };

  const handleUrlSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!urlInput.trim() || !onCaptureUrl) return;
    await onCaptureUrl(urlInput.trim(), viewport);
    setUrlInput('');
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogContent className="w-[calc(100vw-2rem)] sm:max-w-lg max-h-[90dvh] overflow-y-auto p-5 sm:p-6">
        <DialogHeader>
          <DialogTitle className="text-base font-semibold">New Analysis Asset</DialogTitle>
          <DialogDescription className="text-xs">
            Upload a design file, capture a live webpage, or test with a procedural benchmark. All processing runs locally in your browser.
          </DialogDescription>
        </DialogHeader>

        <Tabs defaultValue={defaultTab} className="w-full mt-1">
          <TabsList className="grid w-full grid-cols-3 h-10">
            <TabsTrigger value="upload" className="gap-1.5 text-xs">
              <Upload className="h-3.5 w-3.5" />
              <span>Image</span>
            </TabsTrigger>
            <TabsTrigger value="url" className="gap-1.5 text-xs" disabled={!onCaptureUrl}>
              <Globe className="h-3.5 w-3.5" />
              <span>Website URL</span>
            </TabsTrigger>
            <TabsTrigger value="samples" className="gap-1.5 text-xs" disabled={!onSelectProceduralSample}>
              <LayoutGrid className="h-3.5 w-3.5" />
              <span>Benchmarks</span>
            </TabsTrigger>
          </TabsList>

          {/* Upload Image Tab */}
          <TabsContent value="upload" className="mt-4 space-y-4">
            {error && (
              <div className="flex items-start gap-2.5 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <div
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed p-8 text-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                dragActive
                  ? 'border-primary bg-primary/5'
                  : 'border-border bg-muted/40 hover:border-muted-foreground/40 hover:bg-muted/70'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png, image/jpeg, image/webp, image/avif, image/svg+xml"
                className="hidden"
                onChange={(e) => {
                  if (e.target.files && e.target.files[0]) {
                    processFile(e.target.files[0]);
                  }
                }}
              />
              <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-background border border-border">
                <ImageIcon className="h-5 w-5 text-primary" />
              </div>
              <p className="text-sm font-medium text-foreground">
                Drop an image here, or <span className="text-primary underline underline-offset-4">browse files</span>
              </p>
              <p className="mt-1.5 text-xs text-muted-foreground">
                PNG, JPG, WEBP, AVIF, or SVG up to 25 MB
              </p>
              <div className="mt-4 flex items-center gap-1.5 text-xs text-muted-foreground">
                <ClipboardPaste className="h-3.5 w-3.5" />
                <span>You can also paste directly from clipboard (Ctrl+V / Cmd+V)</span>
              </div>
            </div>
          </TabsContent>

          {/* Website URL Tab */}
          <TabsContent value="url" className="mt-4">
            <form onSubmit={handleUrlSubmit} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="studio-url-input" className="text-xs font-medium">
                  Website URL
                </Label>
                <Input
                  id="studio-url-input"
                  type="text"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  placeholder="https://example.com"
                  className="h-10 font-mono text-xs"
                />
              </div>

              <div className="space-y-2">
                <Label className="text-xs font-medium">Target Viewport</Label>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'desktop', label: 'Desktop', size: '1440px', icon: Monitor },
                      { id: 'tablet', label: 'Tablet', size: '768px', icon: Tablet },
                      { id: 'mobile', label: 'Mobile', size: '390px', icon: Smartphone },
                    ] as const
                  ).map((vp) => {
                    const Icon = vp.icon;
                    const active = viewport === vp.id;
                    return (
                      <Button
                        key={vp.id}
                        type="button"
                        variant={active ? 'default' : 'outline'}
                        onClick={() => setViewport(vp.id)}
                        className="h-auto py-2.5 flex-col gap-1"
                      >
                        <Icon className="h-4 w-4" />
                        <span className="text-xs font-medium">{vp.label}</span>
                        <span
                          className={`text-[10px] font-mono tabular-nums ${
                            active ? 'text-primary-foreground/80' : 'text-muted-foreground'
                          }`}
                        >
                          {vp.size}
                        </span>
                      </Button>
                    );
                  })}
                </div>
              </div>

              <Button
                type="submit"
                disabled={isCapturingUrl || !urlInput.trim()}
                className="w-full h-11 sm:h-10 gap-2"
              >
                {isCapturingUrl ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Capturing page...</span>
                  </>
                ) : (
                  <>
                    <Globe className="h-4 w-4" />
                    <span>Capture & Analyze Page</span>
                  </>
                )}
              </Button>
            </form>
          </TabsContent>

          {/* Procedural Benchmarks Tab */}
          <TabsContent value="samples" className="mt-4">
            <div className="space-y-1.5 max-h-[45vh] overflow-y-auto pr-1">
              {PROCEDURAL_STUDIO_SAMPLES.map((sample) => (
                <button
                  key={sample.id}
                  type="button"
                  onClick={() => {
                    onSelectProceduralSample?.(sample.id);
                    toast.success(`Loaded benchmark "${sample.name}"`);
                    onClose();
                  }}
                  className="w-full flex items-center justify-between gap-3 rounded-lg border border-border bg-card px-3.5 py-3 text-left transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring min-h-[48px]"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-foreground truncate">{sample.name}</div>
                    <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                      <span>{sample.category}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {sample.width}×{sample.height}
                      </span>
                    </div>
                  </div>
                  <span className="text-xs font-medium text-primary shrink-0">Load</span>
                </button>
              ))}
            </div>
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
};
