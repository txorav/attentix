import React, { useMemo, useRef, useState } from 'react';
import {
  StudioProject,
  StorageUsageInfo,
  inferProjectSourceType,
} from '@/services/project-storage';
import { DomainPreset, ViewportMode } from '@/types/studio';
import { PROCEDURAL_STUDIO_SAMPLES } from '@/data/procedural-samples';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import { Separator } from '@/components/ui/separator';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from '@/components/ui/sheet';
import {
  Camera,
  Globe,
  Search,
  Star,
  MoreVertical,
  ArrowUpRight,
  Edit2,
  Copy,
  Trash2,
  X,
  Check,
  Image as ImageIcon,
  Download,
  Upload,
  Loader2,
  Sparkles,
  Smartphone,
  Monitor,
  GitCompare,
} from 'lucide-react';
import { cn } from '@/lib/utils';

type MobileFilterChip = 'all' | 'starred' | 'url' | 'ui_ux' | 'advertising' | 'editorial_book';

export interface ProjectHubMobileProps {
  projects: StudioProject[];
  activeProjectId: string | null;
  storageInfo: StorageUsageInfo;
  isCapturingUrl: boolean;
  onOpenProject: (id: string) => void;
  onQuickUploadFile: (img: HTMLImageElement, filename: string) => void;
  onCaptureUrl: (url: string, viewport: ViewportMode) => void;
  onSelectBenchmark: (sampleId: string) => void;
  onRenameProject: (id: string, newName: string) => void;
  onDuplicateProject: (id: string) => void;
  onToggleStar: (id: string) => void;
  onDeleteProject: (id: string) => void;
  onExportBackup: () => void;
  onImportBackup: (jsonText: string) => void;
  onCompareProjects?: (idA: string, idB: string) => void;
}

const DOMAIN_LABELS: Record<string, string> = {
  ui_ux: 'UI / UX',
  desktop_ui: 'Desktop UI',
  'desktop-ui': 'Desktop UI',
  advertising: 'Ad / Brand',
  editorial_book: 'Editorial',
  fine_art: 'Fine Art',
};

function formatCompactTime(ts: number): string {
  const diff = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diff < 60) return 'now';
  if (diff < 3600) return `${Math.floor(diff / 60)}m`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h`;
  return `${Math.floor(diff / 86400)}d`;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Thumb-first Mobile Project Management Experience.
 * Deliberately distinct from the Desktop Grid/Table Hub:
 * - 1-tap native photo/screenshot picker (no modal hops)
 * - Inline expandable URL capture bar
 * - Swipeable recent projects snap carousel
 * - Generous touch list rows + bottom action sheet for Rename / Duplicate / Star / Delete
 */
export const ProjectHubMobile: React.FC<ProjectHubMobileProps> = ({
  projects,
  activeProjectId,
  storageInfo,
  isCapturingUrl,
  onOpenProject,
  onQuickUploadFile,
  onCaptureUrl,
  onSelectBenchmark,
  onRenameProject,
  onDuplicateProject,
  onToggleStar,
  onDeleteProject,
  onExportBackup,
  onImportBackup,
  onCompareProjects,
}) => {
  const [activeChip, setActiveChip] = useState<MobileFilterChip>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showUrlBar, setShowUrlBar] = useState(false);
  const [urlValue, setUrlValue] = useState('');
  const [urlViewport, setUrlViewport] = useState<ViewportMode>('mobile');

  // Per-project bottom action sheet state
  const [actionProject, setActionProject] = useState<StudioProject | null>(null);
  const [isRenamingInSheet, setIsRenamingInSheet] = useState(false);
  const [renameDraft, setRenameDraft] = useState('');
  const [confirmDeleteInSheet, setConfirmDeleteInSheet] = useState(false);

  const photoInputRef = useRef<HTMLInputElement>(null);
  const importInputRef = useRef<HTMLInputElement>(null);

  const sortedByRecent = useMemo(
    () => [...projects].sort((a, b) => b.updatedAt - a.updatedAt),
    [projects]
  );

  const filteredProjects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sortedByRecent.filter((p) => {
      if (activeChip === 'starred' && !p.starred) return false;
      if (activeChip === 'url' && inferProjectSourceType(p) !== 'url') return false;
      if (
        activeChip === 'ui_ux' &&
        p.domainPreset !== 'ui_ux' &&
        p.domainPreset !== 'desktop_ui' &&
        p.domainPreset !== 'desktop-ui'
      ) {
        return false;
      }
      if (activeChip === 'advertising' && p.domainPreset !== ('advertising' as DomainPreset)) {
        return false;
      }
      if (activeChip === 'editorial_book' && p.domainPreset !== ('editorial_book' as DomainPreset)) {
        return false;
      }
      if (q) {
        const hitName = p.name.toLowerCase().includes(q);
        const hitUrl = (p.websiteUrl || '').toLowerCase().includes(q);
        if (!hitName && !hitUrl) return false;
      }
      return true;
    });
  }, [sortedByRecent, activeChip, searchQuery]);

  const handlePhotoFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => onQuickUploadFile(img, file.name);
      if (typeof reader.result === 'string') {
        img.src = reader.result;
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onImportBackup(reader.result);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleUrlSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!urlValue.trim()) return;
    onCaptureUrl(urlValue.trim(), urlViewport);
    setUrlValue('');
    setShowUrlBar(false);
  };

  const openActionSheet = (proj: StudioProject) => {
    setActionProject(proj);
    setRenameDraft(proj.name);
    setIsRenamingInSheet(false);
    setConfirmDeleteInSheet(false);
  };

  const closeActionSheet = () => {
    setActionProject(null);
    setIsRenamingInSheet(false);
    setConfirmDeleteInSheet(false);
  };

  const commitRename = (e: React.FormEvent) => {
    e.preventDefault();
    if (actionProject && renameDraft.trim()) {
      onRenameProject(actionProject.id, renameDraft.trim());
    }
    closeActionSheet();
  };

  const showRecentCarousel = activeChip === 'all' && !searchQuery.trim() && sortedByRecent.length >= 2;

  return (
    <div className="lg:hidden flex flex-col h-full w-full bg-background overflow-y-auto">
      {/* Top Search & Quick Create */}
      <div className="px-4 pt-3.5 pb-3 space-y-3 bg-card border-b border-border shrink-0">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-base font-semibold tracking-tight text-foreground">Projects</h1>
            <p className="text-xs text-muted-foreground tabular-nums">
              {projects.length} saved locally
            </p>
          </div>

          <Button
            type="button"
            size="sm"
            className="h-9 gap-1.5 px-3 text-xs font-semibold"
            onClick={() => photoInputRef.current?.click()}
          >
            <Camera className="h-3.5 w-3.5" />
            <span>Add Photo</span>
          </Button>
          <input
            ref={photoInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={handlePhotoFileChange}
          />
        </div>

        {/* 1-Tap Quick Actions Row */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => photoInputRef.current?.click()}
            className="flex items-center gap-2.5 rounded-lg border border-border bg-background px-3 py-2.5 min-h-[50px] text-left active:bg-accent transition-colors"
          >
            <div className="h-8 w-8 rounded-md bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <ImageIcon className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-semibold text-foreground truncate">Screenshot</div>
              <div className="text-[11px] text-muted-foreground truncate">From library</div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setShowUrlBar((v) => !v)}
            className={cn(
              'flex items-center gap-2.5 rounded-lg border px-3 py-2.5 min-h-[50px] text-left transition-colors',
              showUrlBar
                ? 'border-primary bg-primary/10'
                : 'border-border bg-background active:bg-accent'
            )}
          >
            <div className="h-8 w-8 rounded-md bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <Globe className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-semibold text-foreground truncate">Website URL</div>
              <div className="text-[11px] text-muted-foreground truncate">Live capture</div>
            </div>
          </button>
        </div>

        {/* Inline Expandable URL Capture Bar */}
        {showUrlBar && (
          <form onSubmit={handleUrlSubmit} className="space-y-2 pt-1">
            <div className="flex items-center gap-2">
              <Input
                value={urlValue}
                onChange={(e) => setUrlValue(e.target.value)}
                placeholder="https://example.com"
                inputMode="url"
                autoCapitalize="none"
                autoCorrect="off"
                className="h-10 font-mono text-xs flex-1"
                autoFocus
              />
              <Button
                type="submit"
                size="sm"
                className="h-10 px-3.5 shrink-0"
                disabled={isCapturingUrl || !urlValue.trim()}
              >
                {isCapturingUrl ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Go'}
              </Button>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setUrlViewport('mobile')}
                className={cn(
                  'flex-1 flex items-center justify-center gap-1.5 rounded-md border py-1.5 text-xs font-medium min-h-[36px]',
                  urlViewport === 'mobile'
                    ? 'border-primary bg-primary/10 text-foreground'
                    : 'border-border bg-background text-muted-foreground'
                )}
              >
                <Smartphone className="h-3.5 w-3.5" />
                <span>Mobile (390px)</span>
              </button>
              <button
                type="button"
                onClick={() => setUrlViewport('desktop')}
                className={cn(
                  'flex-1 flex items-center justify-center gap-1.5 rounded-md border py-1.5 text-xs font-medium min-h-[36px]',
                  urlViewport === 'desktop'
                    ? 'border-primary bg-primary/10 text-foreground'
                    : 'border-border bg-background text-muted-foreground'
                )}
              >
                <Monitor className="h-3.5 w-3.5" />
                <span>Desktop (1440px)</span>
              </button>
            </div>
          </form>
        )}

        {/* Search Input */}
        <div className="relative">
          <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <Input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Find a project..."
            className="h-10 pl-9 pr-8 text-xs"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-muted-foreground"
              aria-label="Clear search"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Horizontal Filter Strip */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 -mx-4 px-4 no-scrollbar">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'starred', label: 'Starred' },
              { id: 'url', label: 'Websites' },
              { id: 'ui_ux', label: 'UI / UX' },
              { id: 'advertising', label: 'Ad / Brand' },
              { id: 'editorial_book', label: 'Editorial' },
            ] as const
          ).map((chip) => {
            const active = activeChip === chip.id;
            return (
              <button
                key={chip.id}
                type="button"
                onClick={() => setActiveChip(chip.id)}
                className={cn(
                  'shrink-0 rounded-md px-3 py-1.5 min-h-[34px] text-xs font-medium transition-colors border',
                  active
                    ? 'bg-primary text-primary-foreground border-primary'
                    : 'bg-background text-muted-foreground border-border active:bg-accent'
                )}
              >
                {chip.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Scroll Body */}
      <div className="flex-1 px-4 py-4 space-y-6 pb-8">
        {/* Swipeable Recent Projects Carousel */}
        {showRecentCarousel && (
          <section className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold text-foreground">Jump Back In</h2>
              <span className="text-[11px] text-muted-foreground">Swipe to browse</span>
            </div>

            <div className="flex gap-3 overflow-x-auto snap-x snap-mandatory -mx-4 px-4 pb-1 no-scrollbar">
              {sortedByRecent.slice(0, 6).map((proj) => {
                const isActive = proj.id === activeProjectId;
                return (
                  <button
                    key={proj.id}
                    type="button"
                    onClick={() => onOpenProject(proj.id)}
                    className={cn(
                      'w-[68vw] max-w-[260px] shrink-0 snap-start rounded-lg border bg-card overflow-hidden text-left active:scale-[0.99] transition-transform',
                      isActive ? 'border-primary' : 'border-border'
                    )}
                  >
                    <div className="aspect-[16/9] bg-muted overflow-hidden border-b border-border">
                      {proj.imageDataUrl ? (
                        <img
                          src={proj.imageDataUrl}
                          alt={proj.name}
                          className="h-full w-full object-cover object-top"
                        />
                      ) : (
                        <div className="h-full w-full flex items-center justify-center text-muted-foreground/40">
                          <ImageIcon className="h-6 w-6" />
                        </div>
                      )}
                    </div>
                    <div className="p-2.5">
                      <div className="text-xs font-semibold text-foreground truncate">
                        {proj.name}
                      </div>
                      <div className="mt-1 text-[11px] text-muted-foreground font-mono tabular-nums truncate">
                        {proj.metrics
                          ? `Clarity ${proj.metrics.clarityScore}% · Load ${proj.metrics.cognitiveLoadScore}%`
                          : DOMAIN_LABELS[proj.domainPreset] || proj.domainPreset}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* All Projects Touch List */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold text-foreground">
              {activeChip === 'all' ? 'All Projects' : 'Filtered Projects'}
            </h2>
            <span className="text-[11px] font-mono tabular-nums text-muted-foreground">
              {filteredProjects.length}
            </span>
          </div>

          {filteredProjects.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border bg-card/50 py-10 px-4 text-center space-y-2">
              <p className="text-xs font-medium text-foreground">No matching projects</p>
              <p className="text-xs text-muted-foreground">
                Add a photo, capture a webpage, or try a benchmark below.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-border/70 rounded-lg border border-border bg-card overflow-hidden">
              {filteredProjects.map((proj) => {
                const isActive = proj.id === activeProjectId;
                return (
                  <div
                    key={proj.id}
                    onClick={() => onOpenProject(proj.id)}
                    className={cn(
                      'flex items-center gap-3 px-3 py-2.5 min-h-[72px] cursor-pointer active:bg-accent/50 transition-colors',
                      isActive && 'bg-primary/5'
                    )}
                  >
                    {/* Thumbnail */}
                    <div className="h-12 w-16 rounded-md border border-border bg-muted overflow-hidden shrink-0">
                      {proj.imageDataUrl ? (
                        <img
                          src={proj.imageDataUrl}
                          alt=""
                          loading="lazy"
                          className="h-full w-full object-cover object-top"
                        />
                      ) : (
                        <div className="h-full w-full flex items-center justify-center text-muted-foreground/40">
                          <ImageIcon className="h-4 w-4" />
                        </div>
                      )}
                    </div>

                    {/* Details */}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-semibold text-foreground truncate">
                          {proj.name}
                        </span>
                        {isActive && (
                          <span className="text-[10px] font-medium text-primary shrink-0">
                            · Open
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 text-[11px] text-muted-foreground font-mono tabular-nums truncate">
                        {proj.metrics
                          ? `Clarity ${proj.metrics.clarityScore}% · Load ${proj.metrics.cognitiveLoadScore}%`
                          : DOMAIN_LABELS[proj.domainPreset] || proj.domainPreset}
                      </div>
                      <div className="text-[11px] text-muted-foreground/80 tabular-nums truncate">
                        {proj.aois?.length ?? 0} AOIs · {formatCompactTime(proj.updatedAt)}
                      </div>
                    </div>

                    {/* Thumb Actions (44x44 targets) */}
                    <div
                      className="flex items-center shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => onToggleStar(proj.id)}
                        aria-label={proj.starred ? 'Unstar project' : 'Star project'}
                        className={cn(
                          'h-11 w-9 flex items-center justify-center rounded-md',
                          proj.starred ? 'text-amber-500' : 'text-muted-foreground/60'
                        )}
                      >
                        <Star className={cn('h-4 w-4', proj.starred && 'fill-current')} />
                      </button>
                      <button
                        type="button"
                        onClick={() => openActionSheet(proj)}
                        aria-label={`More actions for ${proj.name}`}
                        className="h-11 w-9 flex items-center justify-center rounded-md text-muted-foreground active:bg-accent"
                      >
                        <MoreVertical className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Starter Benchmarks Strip */}
        <section className="space-y-2.5">
          <div className="flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5 text-primary" />
            <h2 className="text-xs font-semibold text-foreground">Starter Benchmarks</h2>
          </div>
          <div className="flex gap-2 overflow-x-auto -mx-4 px-4 pb-1 no-scrollbar">
            {PROCEDURAL_STUDIO_SAMPLES.map((sample) => (
              <button
                key={sample.id}
                type="button"
                onClick={() => onSelectBenchmark(sample.id)}
                className="shrink-0 rounded-lg border border-border bg-card px-3 py-2.5 text-left min-w-[165px] active:bg-accent"
              >
                <div className="text-xs font-medium text-foreground truncate">{sample.name}</div>
                <div className="text-[11px] text-muted-foreground mt-0.5 tabular-nums">
                  {sample.category}
                </div>
              </button>
            ))}
          </div>
        </section>

        <Separator />

        {/* Compact Storage & Backup Footer */}
        <section className="space-y-3">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Device storage</span>
              <span className="font-mono tabular-nums">
                {formatBytes(storageInfo.usedBytes)} / 5 MB
              </span>
            </div>
            <Progress value={storageInfo.percentUsed} className="h-1.5" />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <Button
              type="button"
              variant="outline"
              className="h-10 text-xs gap-1.5"
              onClick={onExportBackup}
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export Backup</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              className="h-10 text-xs gap-1.5"
              onClick={() => importInputRef.current?.click()}
            >
              <Upload className="h-3.5 w-3.5" />
              <span>Import Backup</span>
            </Button>
            <input
              ref={importInputRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={handleImportFile}
            />
          </div>
        </section>
      </div>

      {/* Per-Project Bottom Action Sheet (1-Thumb Management) */}
      <Sheet open={Boolean(actionProject)} onOpenChange={(o) => !o && closeActionSheet()}>
        <SheetContent side="bottom" className="px-4 pb-6 pt-2">
          {actionProject && (
            <div className="space-y-4">
              <SheetHeader className="text-left pb-2 border-b border-border">
                <SheetTitle className="text-sm truncate">{actionProject.name}</SheetTitle>
                <SheetDescription className="text-xs tabular-nums">
                  {DOMAIN_LABELS[actionProject.domainPreset] || actionProject.domainPreset} ·{' '}
                  {actionProject.width}×{actionProject.height} · {actionProject.aois?.length ?? 0}{' '}
                  AOIs
                </SheetDescription>
              </SheetHeader>

              {isRenamingInSheet ? (
                <form onSubmit={commitRename} className="space-y-3">
                  <Input
                    value={renameDraft}
                    onChange={(e) => setRenameDraft(e.target.value)}
                    placeholder="Project title"
                    className="h-11 text-sm"
                    autoFocus
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      className="h-11"
                      onClick={() => setIsRenamingInSheet(false)}
                    >
                      Cancel
                    </Button>
                    <Button type="submit" className="h-11 gap-1.5" disabled={!renameDraft.trim()}>
                      <Check className="h-4 w-4" />
                      <span>Save Name</span>
                    </Button>
                  </div>
                </form>
              ) : (
                <div className="space-y-1.5">
                  <Button
                    type="button"
                    variant="default"
                    className="w-full h-12 justify-start gap-3 px-4 text-sm font-medium"
                    onClick={() => {
                      onOpenProject(actionProject.id);
                      closeActionSheet();
                    }}
                  >
                    <ArrowUpRight className="h-4 w-4" />
                    <span>Open in Studio</span>
                  </Button>

                  {onCompareProjects && activeProjectId && actionProject.id !== activeProjectId && (
                    <Button
                      type="button"
                      variant="outline"
                      className="w-full h-12 justify-start gap-3 px-4 text-sm font-medium"
                      onClick={() => {
                        onCompareProjects(activeProjectId, actionProject.id);
                        closeActionSheet();
                      }}
                    >
                      <GitCompare className="h-4 w-4 text-primary" />
                      <span>Compare with Current</span>
                    </Button>
                  )}

                  <Button
                    type="button"
                    variant="ghost"
                    className="w-full h-12 justify-start gap-3 px-4 text-sm"
                    onClick={() => setIsRenamingInSheet(true)}
                  >
                    <Edit2 className="h-4 w-4 text-muted-foreground" />
                    <span>Rename Project</span>
                  </Button>

                  <Button
                    type="button"
                    variant="ghost"
                    className="w-full h-12 justify-start gap-3 px-4 text-sm"
                    onClick={() => {
                      onDuplicateProject(actionProject.id);
                      closeActionSheet();
                    }}
                  >
                    <Copy className="h-4 w-4 text-muted-foreground" />
                    <span>Duplicate Project</span>
                  </Button>

                  <Button
                    type="button"
                    variant="ghost"
                    className="w-full h-12 justify-start gap-3 px-4 text-sm"
                    onClick={() => {
                      onToggleStar(actionProject.id);
                      closeActionSheet();
                    }}
                  >
                    <Star
                      className={cn(
                        'h-4 w-4',
                        actionProject.starred
                          ? 'text-amber-500 fill-current'
                          : 'text-muted-foreground'
                      )}
                    />
                    <span>{actionProject.starred ? 'Remove Star' : 'Star Project'}</span>
                  </Button>

                  {projects.length > 1 && (
                    <>
                      <Separator className="my-2" />
                      {confirmDeleteInSheet ? (
                        <div className="grid grid-cols-2 gap-2 pt-1">
                          <Button
                            type="button"
                            variant="outline"
                            className="h-11"
                            onClick={() => setConfirmDeleteInSheet(false)}
                          >
                            Keep Project
                          </Button>
                          <Button
                            type="button"
                            variant="destructive"
                            className="h-11 gap-1.5"
                            onClick={() => {
                              onDeleteProject(actionProject.id);
                              closeActionSheet();
                            }}
                          >
                            <Trash2 className="h-4 w-4" />
                            <span>Confirm Delete</span>
                          </Button>
                        </div>
                      ) : (
                        <Button
                          type="button"
                          variant="ghost"
                          className="w-full h-12 justify-start gap-3 px-4 text-sm text-destructive hover:text-destructive hover:bg-destructive/10"
                          onClick={() => setConfirmDeleteInSheet(true)}
                        >
                          <Trash2 className="h-4 w-4" />
                          <span>Delete Project</span>
                        </Button>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
};
