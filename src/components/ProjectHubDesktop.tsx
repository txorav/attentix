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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  FolderOpen,
  Star,
  Globe,
  Image as ImageIcon,
  LayoutGrid,
  List,
  Search,
  Plus,
  MoreHorizontal,
  Copy,
  Trash2,
  Edit2,
  Download,
  Upload,
  FlaskConical,
  ArrowUpRight,
  X,
  Check,
  HardDrive,
  Sparkles,
  GitCompare,
} from 'lucide-react';
import { cn } from '@/lib/utils';

type FilterScope =
  | 'all'
  | 'starred'
  | 'url'
  | 'upload'
  | 'benchmark'
  | 'domain:ui_ux'
  | 'domain:advertising'
  | 'domain:editorial_book'
  | 'domain:fine_art';

type SortOption = 'updated' | 'clarity_desc' | 'load_asc' | 'name_asc';

export interface ProjectHubDesktopProps {
  projects: StudioProject[];
  activeProjectId: string | null;
  storageInfo: StorageUsageInfo;
  onOpenProject: (id: string) => void;
  onCreateNewUpload: () => void;
  onCaptureUrl: (url: string, viewport: ViewportMode) => void;
  onSelectBenchmark: (sampleId: string) => void;
  onRenameProject: (id: string, newName: string) => void;
  onDuplicateProject: (id: string) => void;
  onToggleStar: (id: string) => void;
  onDeleteProject: (id: string) => void;
  onBulkDeleteProjects: (ids: string[]) => void;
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

function formatRelativeTime(timestamp: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 60) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  if (diffSec < 604800) return `${Math.floor(diffSec / 86400)}d ago`;
  return new Date(timestamp).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const ProjectHubDesktop: React.FC<ProjectHubDesktopProps> = ({
  projects,
  activeProjectId,
  storageInfo,
  onOpenProject,
  onCreateNewUpload,
  onCaptureUrl,
  onSelectBenchmark,
  onRenameProject,
  onDuplicateProject,
  onToggleStar,
  onDeleteProject,
  onBulkDeleteProjects,
  onExportBackup,
  onImportBackup,
  onCompareProjects,
}) => {
  const [filterScope, setFilterScope] = useState<FilterScope>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortOption>('updated');
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // Inline Quick URL Dialog
  const [urlDialogOpen, setUrlDialogOpen] = useState(false);
  const [quickUrl, setQuickUrl] = useState('');
  const [quickViewport, setQuickViewport] = useState<ViewportMode>('desktop');

  // Rename Dialog
  const [renameTarget, setRenameTarget] = useState<StudioProject | null>(null);
  const [renameValue, setRenameValue] = useState('');

  // Delete Confirmation Dialog
  const [deleteTargetIds, setDeleteTargetIds] = useState<string[] | null>(null);

  const importInputRef = useRef<HTMLInputElement>(null);

  const counts = useMemo(() => {
    const map = {
      all: projects.length,
      starred: 0,
      url: 0,
      upload: 0,
      benchmark: 0,
      ui_ux: 0,
      advertising: 0,
      editorial_book: 0,
      fine_art: 0,
    };
    for (const p of projects) {
      if (p.starred) map.starred++;
      const src = inferProjectSourceType(p);
      if (src === 'url') map.url++;
      else if (src === 'benchmark') map.benchmark++;
      else map.upload++;

      if (p.domainPreset === 'ui_ux' || p.domainPreset === 'desktop_ui' || p.domainPreset === 'desktop-ui') {
        map.ui_ux++;
      } else if (p.domainPreset === 'advertising') {
        map.advertising++;
      } else if (p.domainPreset === 'editorial_book') {
        map.editorial_book++;
      } else if (p.domainPreset === 'fine_art') {
        map.fine_art++;
      }
    }
    return map;
  }, [projects]);

  const filteredProjects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    const list = projects.filter((p) => {
      if (filterScope === 'starred' && !p.starred) return false;
      if (filterScope === 'url' && inferProjectSourceType(p) !== 'url') return false;
      if (filterScope === 'upload' && inferProjectSourceType(p) !== 'upload') return false;
      if (filterScope === 'benchmark' && inferProjectSourceType(p) !== 'benchmark') return false;
      if (filterScope.startsWith('domain:')) {
        const domain = filterScope.replace('domain:', '') as DomainPreset;
        if (domain === 'ui_ux') {
          if (p.domainPreset !== 'ui_ux' && p.domainPreset !== 'desktop_ui' && p.domainPreset !== 'desktop-ui') {
            return false;
          }
        } else if (p.domainPreset !== domain) {
          return false;
        }
      }

      if (q) {
        const inName = p.name.toLowerCase().includes(q);
        const inUrl = (p.websiteUrl || '').toLowerCase().includes(q);
        const inDomain = (DOMAIN_LABELS[p.domainPreset] || p.domainPreset).toLowerCase().includes(q);
        if (!inName && !inUrl && !inDomain) return false;
      }

      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'updated') return b.updatedAt - a.updatedAt;
      if (sortBy === 'clarity_desc') {
        return (b.metrics?.clarityScore ?? -1) - (a.metrics?.clarityScore ?? -1);
      }
      if (sortBy === 'load_asc') {
        return (a.metrics?.cognitiveLoadScore ?? 999) - (b.metrics?.cognitiveLoadScore ?? 999);
      }
      return a.name.localeCompare(b.name);
    });
  }, [projects, filterScope, searchQuery, sortBy]);

  const toggleSelection = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAllVisible = () => {
    if (filteredProjects.length === 0) return;
    const allSelected = filteredProjects.every((p) => selectedIds.has(p.id));
    if (allSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filteredProjects.map((p) => p.id)));
    }
  };

  const handleConfirmRename = (e: React.FormEvent) => {
    e.preventDefault();
    if (renameTarget && renameValue.trim()) {
      onRenameProject(renameTarget.id, renameValue.trim());
    }
    setRenameTarget(null);
  };

  const handleConfirmDelete = () => {
    if (!deleteTargetIds || deleteTargetIds.length === 0) return;
    if (deleteTargetIds.length === 1) {
      onDeleteProject(deleteTargetIds[0]);
    } else {
      onBulkDeleteProjects(deleteTargetIds);
    }
    setSelectedIds((prev) => {
      const next = new Set(prev);
      deleteTargetIds.forEach((id) => next.delete(id));
      return next;
    });
    setDeleteTargetIds(null);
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

  const handleQuickUrlSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickUrl.trim()) return;
    onCaptureUrl(quickUrl.trim(), quickViewport);
    setQuickUrl('');
    setUrlDialogOpen(false);
  };

  const scopeTitle: Record<FilterScope, string> = {
    all: 'All Projects',
    starred: 'Starred Projects',
    url: 'Live Websites',
    upload: 'Uploaded Designs',
    benchmark: 'Procedural Benchmarks',
    'domain:ui_ux': 'UI / UX Interfaces',
    'domain:advertising': 'Ad & Brand Creatives',
    'domain:editorial_book': 'Editorial Layouts',
    'domain:fine_art': 'Fine Art & Photography',
  };

  return (
    <div className="hidden lg:flex h-full w-full overflow-hidden bg-background">
      {/* Left Navigation Sidebar */}
      <aside className="w-64 shrink-0 border-r border-border bg-card flex flex-col justify-between p-3.5 select-none">
        <div className="space-y-5 overflow-y-auto pr-0.5">
          <Button
            type="button"
            onClick={onCreateNewUpload}
            className="w-full h-9 gap-2 text-xs font-semibold justify-center"
          >
            <Plus className="h-4 w-4" />
            <span>New Project</span>
          </Button>

          {/* Views */}
          <div className="space-y-1">
            <div className="px-2.5 pb-1 text-[11px] font-medium text-muted-foreground">
              Workspace
            </div>
            {(
              [
                { id: 'all', label: 'All Projects', icon: FolderOpen, count: counts.all },
                { id: 'starred', label: 'Starred', icon: Star, count: counts.starred },
                { id: 'url', label: 'Websites', icon: Globe, count: counts.url },
                { id: 'upload', label: 'Uploaded Designs', icon: ImageIcon, count: counts.upload },
                { id: 'benchmark', label: 'Benchmarks', icon: FlaskConical, count: counts.benchmark },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const active = filterScope === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setFilterScope(item.id)}
                  className={cn(
                    'w-full flex items-center justify-between rounded-md px-2.5 py-2 text-xs transition-colors',
                    active
                      ? 'bg-primary/10 text-foreground font-medium'
                      : 'text-muted-foreground hover:bg-accent hover:text-foreground'
                  )}
                >
                  <span className="flex items-center gap-2.5 truncate">
                    <Icon className={cn('h-3.5 w-3.5 shrink-0', active && 'text-primary')} />
                    <span className="truncate">{item.label}</span>
                  </span>
                  <span className="font-mono text-[11px] tabular-nums opacity-75">
                    {item.count}
                  </span>
                </button>
              );
            })}
          </div>

          <Separator />

          {/* Domain Priors */}
          <div className="space-y-1">
            <div className="px-2.5 pb-1 text-[11px] font-medium text-muted-foreground">
              Domain Preset
            </div>
            {(
              [
                { id: 'domain:ui_ux', label: 'UI / UX', count: counts.ui_ux },
                { id: 'domain:advertising', label: 'Ad / Brand', count: counts.advertising },
                { id: 'domain:editorial_book', label: 'Editorial', count: counts.editorial_book },
                { id: 'domain:fine_art', label: 'Fine Art', count: counts.fine_art },
              ] as const
            ).map((item) => {
              const active = filterScope === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setFilterScope(item.id)}
                  className={cn(
                    'w-full flex items-center justify-between rounded-md px-2.5 py-1.5 text-xs transition-colors',
                    active
                      ? 'bg-primary/10 text-foreground font-medium'
                      : 'text-muted-foreground hover:bg-accent hover:text-foreground'
                  )}
                >
                  <span className="truncate">{item.label}</span>
                  <span className="font-mono text-[11px] tabular-nums opacity-75">
                    {item.count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Bottom Storage & Backup Controls */}
        <div className="pt-3 border-t border-border space-y-3">
          <div className="space-y-1.5 px-1">
            <div className="flex items-center justify-between text-[11px] text-muted-foreground">
              <span className="flex items-center gap-1.5">
                <HardDrive className="h-3 w-3" />
                <span>Local Storage</span>
              </span>
              <span className="font-mono tabular-nums">
                {formatBytes(storageInfo.usedBytes)} / 5 MB
              </span>
            </div>
            <Progress value={storageInfo.percentUsed} className="h-1.5" />
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 text-[11px] gap-1.5 px-2"
              onClick={onExportBackup}
            >
              <Download className="h-3 w-3" />
              <span>Backup</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 text-[11px] gap-1.5 px-2"
              onClick={() => importInputRef.current?.click()}
            >
              <Upload className="h-3 w-3" />
              <span>Import</span>
            </Button>
            <input
              ref={importInputRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={handleImportFile}
            />
          </div>
        </div>
      </aside>

      {/* Main Content Workspace */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Top Toolbar */}
        <div className="px-6 py-4 border-b border-border bg-background flex items-center justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <h1 className="text-base font-semibold tracking-tight text-foreground truncate">
              {scopeTitle[filterScope]}
            </h1>
            <p className="text-xs text-muted-foreground tabular-nums mt-0.5">
              {filteredProjects.length} {filteredProjects.length === 1 ? 'project' : 'projects'} ·
              stored privately in browser
            </p>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {selectedIds.size > 0 && (
              <div className="flex items-center gap-2 pr-2 border-r border-border">
                <span className="text-xs text-muted-foreground font-mono tabular-nums">
                  {selectedIds.size} selected
                </span>
                {selectedIds.size === 2 && onCompareProjects && (
                  <Button
                    type="button"
                    size="sm"
                    className="h-8 text-xs gap-1.5"
                    onClick={() => {
                      const [idA, idB] = Array.from(selectedIds);
                      onCompareProjects(idA, idB);
                      setSelectedIds(new Set());
                    }}
                  >
                    <GitCompare className="h-3.5 w-3.5" />
                    <span>Compare (2)</span>
                  </Button>
                )}
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  className="h-8 text-xs gap-1.5"
                  onClick={() => setDeleteTargetIds(Array.from(selectedIds))}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Delete</span>
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8"
                  onClick={() => setSelectedIds(new Set())}
                  title="Clear selection"
                >
                  <X className="h-3.5 w-3.5" />
                </Button>
              </div>
            )}

            {/* Search */}
            <div className="relative w-64">
              <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search projects..."
                className="h-8 pl-8 pr-7 text-xs"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {/* Sort */}
            <Select value={sortBy} onValueChange={(v) => setSortBy(v as SortOption)}>
              <SelectTrigger className="h-8 w-[156px] text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="updated">Recently Updated</SelectItem>
                <SelectItem value="clarity_desc">Highest Clarity</SelectItem>
                <SelectItem value="load_asc">Lowest Load</SelectItem>
                <SelectItem value="name_asc">Name (A–Z)</SelectItem>
              </SelectContent>
            </Select>

            {/* View Mode Toggle */}
            <div className="inline-flex items-center rounded-md bg-muted p-0.5 border border-border/60">
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                title="Grid view"
                className={cn(
                  'p-1.5 rounded transition-colors',
                  viewMode === 'grid'
                    ? 'bg-background text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('table')}
                title="Table view"
                className={cn(
                  'p-1.5 rounded transition-colors',
                  viewMode === 'table'
                    ? 'bg-background text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                <List className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Scrollable Project Gallery / Table */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {/* Quick-Start Row */}
          <div className="grid grid-cols-3 gap-3">
            <button
              type="button"
              onClick={onCreateNewUpload}
              className="group flex items-center gap-3 rounded-lg border border-border bg-card p-3.5 text-left transition-colors hover:border-primary/60 hover:bg-accent/30"
            >
              <div className="h-9 w-9 rounded-md bg-primary/10 text-primary flex items-center justify-center shrink-0">
                <Upload className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-semibold text-foreground">Upload Design</div>
                <div className="text-[11px] text-muted-foreground truncate">
                  PNG, JPG, WebP mockup or screenshot
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setUrlDialogOpen(true)}
              className="group flex items-center gap-3 rounded-lg border border-border bg-card p-3.5 text-left transition-colors hover:border-primary/60 hover:bg-accent/30"
            >
              <div className="h-9 w-9 rounded-md bg-primary/10 text-primary flex items-center justify-center shrink-0">
                <Globe className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-semibold text-foreground">Capture Live URL</div>
                <div className="text-[11px] text-muted-foreground truncate">
                  Inspect desktop, tablet, or mobile webpage
                </div>
              </div>
            </button>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className="group flex items-center justify-between gap-3 rounded-lg border border-border bg-card p-3.5 text-left transition-colors hover:border-primary/60 hover:bg-accent/30"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="h-9 w-9 rounded-md bg-primary/10 text-primary flex items-center justify-center shrink-0">
                      <Sparkles className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-foreground">Start from Benchmark</div>
                      <div className="text-[11px] text-muted-foreground truncate">
                        {PROCEDURAL_STUDIO_SAMPLES.length} calibrated reference scenes
                      </div>
                    </div>
                  </div>
                  <ArrowUpRight className="h-4 w-4 text-muted-foreground shrink-0" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-72">
                {PROCEDURAL_STUDIO_SAMPLES.map((sample) => (
                  <DropdownMenuItem
                    key={sample.id}
                    onSelect={() => onSelectBenchmark(sample.id)}
                    className="flex-col items-start gap-0.5 py-2"
                  >
                    <span className="text-xs font-medium text-foreground">{sample.name}</span>
                    <span className="text-[11px] text-muted-foreground tabular-nums">
                      {sample.category} · {sample.width}×{sample.height}
                    </span>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>

          {/* Empty State */}
          {filteredProjects.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-center rounded-lg border border-dashed border-border bg-card/40">
              <FolderOpen className="h-8 w-8 text-muted-foreground/40 mb-3" />
              <p className="text-sm font-medium text-foreground">No matching projects</p>
              <p className="text-xs text-muted-foreground mt-1 max-w-sm">
                Try clearing your search or filter, or create a new attention analysis from an image or URL.
              </p>
              {(searchQuery || filterScope !== 'all') && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="mt-4 h-8 text-xs"
                  onClick={() => {
                    setSearchQuery('');
                    setFilterScope('all');
                  }}
                >
                  Reset Filters
                </Button>
              )}
            </div>
          ) : viewMode === 'grid' ? (
            /* GRID VIEW */
            <div className="grid grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-4">
              {filteredProjects.map((project) => {
                const isActive = project.id === activeProjectId;
                const isSelected = selectedIds.has(project.id);
                const domainLabel = DOMAIN_LABELS[project.domainPreset] || project.domainPreset;

                return (
                  <div
                    key={project.id}
                    onClick={() => onOpenProject(project.id)}
                    className={cn(
                      'group rounded-lg border bg-card overflow-hidden flex flex-col cursor-pointer transition-colors',
                      isSelected
                        ? 'border-primary ring-1 ring-primary/40'
                        : isActive
                        ? 'border-primary/80 ring-1 ring-primary/30'
                        : 'border-border hover:border-foreground/30'
                    )}
                  >
                    {/* Thumbnail */}
                    <div className="relative aspect-[16/10] bg-muted overflow-hidden border-b border-border">
                      {project.imageDataUrl ? (
                        <img
                          src={project.imageDataUrl}
                          alt={project.name}
                          loading="lazy"
                          className="h-full w-full object-cover object-top transition-transform duration-300 group-hover:scale-[1.02]"
                        />
                      ) : (
                        <div className="h-full w-full flex items-center justify-center text-muted-foreground/40">
                          <ImageIcon className="h-8 w-8" />
                        </div>
                      )}

                      {/* Top-left Select Checkbox for Quick Compare / Bulk Actions */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleSelection(project.id);
                        }}
                        title={isSelected ? 'Deselect project' : 'Select project to compare or delete'}
                        aria-label={`Select ${project.name}`}
                        className={cn(
                          'absolute top-2 left-2 h-6 w-6 rounded flex items-center justify-center border transition-opacity backdrop-blur-sm',
                          isSelected
                            ? 'bg-primary border-primary text-primary-foreground opacity-100'
                            : selectedIds.size > 0
                            ? 'bg-background/85 border-border/80 text-transparent opacity-100 hover:border-primary'
                            : 'bg-background/85 border-border/80 text-transparent opacity-0 group-hover:opacity-100 hover:border-primary'
                        )}
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>

                      {/* Top-right Star button */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleStar(project.id);
                        }}
                        title={project.starred ? 'Remove star' : 'Star project'}
                        className={cn(
                          'absolute top-2 right-2 h-7 w-7 rounded-md flex items-center justify-center bg-background/85 backdrop-blur-sm border border-border/60 transition-opacity',
                          project.starred
                            ? 'text-amber-500 opacity-100'
                            : 'text-muted-foreground opacity-0 group-hover:opacity-100 hover:text-foreground'
                        )}
                      >
                        <Star className={cn('h-3.5 w-3.5', project.starred && 'fill-current')} />
                      </button>
                    </div>

                    {/* Metadata Body */}
                    <div className="p-3.5 flex-1 flex flex-col justify-between gap-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <h3 className="text-xs font-semibold text-foreground truncate">
                              {project.name}
                            </h3>
                            {isActive && (
                              <span className="text-[10px] font-medium text-primary shrink-0">
                                · Active
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-muted-foreground mt-0.5 truncate tabular-nums">
                            {domainLabel} · {project.width}×{project.height} ·{' '}
                            {formatRelativeTime(project.updatedAt)}
                          </div>
                        </div>

                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 shrink-0 text-muted-foreground hover:text-foreground"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <MoreHorizontal className="h-4 w-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
                            <DropdownMenuItem onSelect={() => onOpenProject(project.id)}>
                              <ArrowUpRight className="h-3.5 w-3.5 mr-2" />
                              Open in Studio
                            </DropdownMenuItem>
                            {onCompareProjects && activeProjectId && project.id !== activeProjectId && (
                              <DropdownMenuItem onSelect={() => onCompareProjects(activeProjectId, project.id)}>
                                <GitCompare className="h-3.5 w-3.5 mr-2" />
                                Compare with Active
                              </DropdownMenuItem>
                            )}
                            <DropdownMenuItem
                              onSelect={() => {
                                setRenameTarget(project);
                                setRenameValue(project.name);
                              }}
                            >
                              <Edit2 className="h-3.5 w-3.5 mr-2" />
                              Rename
                            </DropdownMenuItem>
                            <DropdownMenuItem onSelect={() => onDuplicateProject(project.id)}>
                              <Copy className="h-3.5 w-3.5 mr-2" />
                              Duplicate
                            </DropdownMenuItem>
                            <DropdownMenuItem onSelect={() => onToggleStar(project.id)}>
                              <Star className="h-3.5 w-3.5 mr-2" />
                              {project.starred ? 'Remove Star' : 'Star Project'}
                            </DropdownMenuItem>
                            {projects.length > 1 && (
                              <>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem
                                  className="text-destructive focus:text-destructive"
                                  onSelect={() => setDeleteTargetIds([project.id])}
                                >
                                  <Trash2 className="h-3.5 w-3.5 mr-2" />
                                  Delete
                                </DropdownMenuItem>
                              </>
                            )}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>

                      {/* Clean numeric diagnostics footer */}
                      <div className="grid grid-cols-3 gap-2 pt-2.5 border-t border-border/60 font-mono tabular-nums">
                        <div>
                          <span className="block text-[10px] font-sans text-muted-foreground">
                            Clarity
                          </span>
                          <span className="text-xs font-semibold text-foreground">
                            {project.metrics ? `${project.metrics.clarityScore}%` : '—'}
                          </span>
                        </div>
                        <div>
                          <span className="block text-[10px] font-sans text-muted-foreground">
                            Load
                          </span>
                          <span className="text-xs font-medium text-foreground">
                            {project.metrics ? `${project.metrics.cognitiveLoadScore}%` : '—'}
                          </span>
                        </div>
                        <div>
                          <span className="block text-[10px] font-sans text-muted-foreground">
                            AOIs
                          </span>
                          <span className="text-xs text-muted-foreground">
                            {project.aois?.length ?? 0}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            /* COMPACT TABLE VIEW WITH BULK SELECT */
            <div className="rounded-lg border border-border bg-card overflow-hidden">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-border bg-muted/40 text-[11px] font-medium text-muted-foreground">
                    <th className="w-10 px-3 py-2.5">
                      <button
                        type="button"
                        onClick={toggleSelectAllVisible}
                        aria-label="Select all projects"
                        className={cn(
                          'h-4 w-4 rounded border flex items-center justify-center transition-colors',
                          filteredProjects.length > 0 &&
                            filteredProjects.every((p) => selectedIds.has(p.id))
                            ? 'bg-primary border-primary text-primary-foreground'
                            : 'border-border bg-background'
                        )}
                      >
                        {filteredProjects.length > 0 &&
                          filteredProjects.every((p) => selectedIds.has(p.id)) && (
                            <Check className="h-3 w-3" />
                          )}
                      </button>
                    </th>
                    <th className="px-3 py-2.5">Project</th>
                    <th className="px-3 py-2.5">Domain</th>
                    <th className="px-3 py-2.5 text-right">Clarity</th>
                    <th className="px-3 py-2.5 text-right">Load</th>
                    <th className="px-3 py-2.5 text-right">AOIs</th>
                    <th className="px-3 py-2.5 text-right">Updated</th>
                    <th className="w-20 px-3 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70 text-xs">
                  {filteredProjects.map((project) => {
                    const isSelected = selectedIds.has(project.id);
                    const isActive = project.id === activeProjectId;
                    return (
                      <tr
                        key={project.id}
                        onClick={() => onOpenProject(project.id)}
                        className={cn(
                          'cursor-pointer transition-colors hover:bg-accent/40',
                          isActive && 'bg-primary/5'
                        )}
                      >
                        <td
                          className="px-3 py-2.5"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleSelection(project.id);
                          }}
                        >
                          <button
                            type="button"
                            aria-label={`Select ${project.name}`}
                            className={cn(
                              'h-4 w-4 rounded border flex items-center justify-center transition-colors',
                              isSelected
                                ? 'bg-primary border-primary text-primary-foreground'
                                : 'border-border bg-background'
                            )}
                          >
                            {isSelected && <Check className="h-3 w-3" />}
                          </button>
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="h-8 w-12 rounded border border-border bg-muted overflow-hidden shrink-0">
                              {project.imageDataUrl ? (
                                <img
                                  src={project.imageDataUrl}
                                  alt=""
                                  className="h-full w-full object-cover object-top"
                                />
                              ) : null}
                            </div>
                            <div className="min-w-0">
                              <div className="font-medium text-foreground truncate flex items-center gap-1.5">
                                <span className="truncate">{project.name}</span>
                                {isActive && (
                                  <span className="text-[10px] text-primary shrink-0">· Active</span>
                                )}
                              </div>
                              <div className="text-[11px] text-muted-foreground font-mono tabular-nums truncate">
                                {project.websiteUrl || `${project.width}×${project.height}`}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-muted-foreground whitespace-nowrap">
                          {DOMAIN_LABELS[project.domainPreset] || project.domainPreset}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums font-semibold text-foreground">
                          {project.metrics ? `${project.metrics.clarityScore}%` : '—'}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums text-foreground">
                          {project.metrics ? `${project.metrics.cognitiveLoadScore}%` : '—'}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums text-muted-foreground">
                          {project.aois?.length ?? 0}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums text-muted-foreground whitespace-nowrap">
                          {formatRelativeTime(project.updatedAt)}
                        </td>
                        <td
                          className="px-3 py-2.5 text-right"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center gap-0.5">
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className={cn(
                                'h-7 w-7',
                                project.starred
                                  ? 'text-amber-500'
                                  : 'text-muted-foreground hover:text-foreground'
                              )}
                              onClick={() => onToggleStar(project.id)}
                            >
                              <Star
                                className={cn('h-3.5 w-3.5', project.starred && 'fill-current')}
                              />
                            </Button>
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  className="h-7 w-7 text-muted-foreground hover:text-foreground"
                                >
                                  <MoreHorizontal className="h-4 w-4" />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end">
                                <DropdownMenuItem onSelect={() => onOpenProject(project.id)}>
                                  <ArrowUpRight className="h-3.5 w-3.5 mr-2" />
                                  Open in Studio
                                </DropdownMenuItem>
                                {onCompareProjects && activeProjectId && project.id !== activeProjectId && (
                                  <DropdownMenuItem onSelect={() => onCompareProjects(activeProjectId, project.id)}>
                                    <GitCompare className="h-3.5 w-3.5 mr-2" />
                                    Compare with Active
                                  </DropdownMenuItem>
                                )}
                                <DropdownMenuItem
                                  onSelect={() => {
                                    setRenameTarget(project);
                                    setRenameValue(project.name);
                                  }}
                                >
                                  <Edit2 className="h-3.5 w-3.5 mr-2" />
                                  Rename
                                </DropdownMenuItem>
                                <DropdownMenuItem onSelect={() => onDuplicateProject(project.id)}>
                                  <Copy className="h-3.5 w-3.5 mr-2" />
                                  Duplicate
                                </DropdownMenuItem>
                                {projects.length > 1 && (
                                  <>
                                    <DropdownMenuSeparator />
                                    <DropdownMenuItem
                                      className="text-destructive focus:text-destructive"
                                      onSelect={() => setDeleteTargetIds([project.id])}
                                    >
                                      <Trash2 className="h-3.5 w-3.5 mr-2" />
                                      Delete
                                    </DropdownMenuItem>
                                  </>
                                )}
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Quick URL Capture Dialog */}
      <Dialog open={urlDialogOpen} onOpenChange={setUrlDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Capture Live Webpage</DialogTitle>
            <DialogDescription>
              Enter a public URL to capture its viewport and compute visual attention heatmaps.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleQuickUrlSubmit} className="space-y-4">
            <Input
              value={quickUrl}
              onChange={(e) => setQuickUrl(e.target.value)}
              placeholder="https://example.com"
              className="font-mono text-xs"
              autoFocus
            />
            <div className="flex items-center gap-1.5">
              {(['desktop', 'tablet', 'mobile'] as const).map((vp) => (
                <Button
                  key={vp}
                  type="button"
                  variant={quickViewport === vp ? 'default' : 'outline'}
                  size="sm"
                  className="flex-1 h-8 text-xs capitalize"
                  onClick={() => setQuickViewport(vp)}
                >
                  {vp}
                </Button>
              ))}
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setUrlDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={!quickUrl.trim()}>
                Capture & Analyze
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Rename Project Dialog */}
      <Dialog open={Boolean(renameTarget)} onOpenChange={(o) => !o && setRenameTarget(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Rename Project</DialogTitle>
            <DialogDescription>Update the display title for this analysis project.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleConfirmRename} className="space-y-4">
            <Input
              value={renameValue}
              onChange={(e) => setRenameValue(e.target.value)}
              placeholder="Project title"
              autoFocus
            />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setRenameTarget(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={!renameValue.trim()}>
                Save Name
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <Dialog
        open={Boolean(deleteTargetIds && deleteTargetIds.length > 0)}
        onOpenChange={(o) => !o && setDeleteTargetIds(null)}
      >
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>
              Delete {deleteTargetIds?.length === 1 ? 'Project' : `${deleteTargetIds?.length} Projects`}
            </DialogTitle>
            <DialogDescription>
              This permanently removes the selected project data, AOIs, and saved snapshots from local browser storage.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setDeleteTargetIds(null)}>
              Cancel
            </Button>
            <Button type="button" variant="destructive" onClick={handleConfirmDelete}>
              Delete Permanently
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};
