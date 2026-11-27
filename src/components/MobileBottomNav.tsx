import React from 'react';
import { FolderKanban, Eye, GitCompare, SlidersHorizontal, BarChart3 } from 'lucide-react';
import { cn } from '@/lib/utils';

export type MobileSheetTab = 'none' | 'controls' | 'insights' | 'studio';

interface MobileBottomNavProps {
  activeView: 'projects' | 'studio' | 'compare';
  onChangeView: (view: 'projects' | 'studio' | 'compare') => void;
  activeSheet: MobileSheetTab;
  onSelectSheet: (sheet: MobileSheetTab) => void;
  aoiCount: number;
  projectCount: number;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  activeView,
  onChangeView,
  activeSheet,
  onSelectSheet,
  aoiCount,
  projectCount,
}) => {
  const isProjectsActive = activeView === 'projects' && activeSheet === 'none';
  const isCanvasActive = activeView === 'studio' && activeSheet === 'none';
  const isCompareActive = activeView === 'compare' && activeSheet === 'none';
  const isControlsActive = activeSheet === 'controls';
  const isInsightsActive = activeSheet === 'insights';

  const items = [
    {
      id: 'projects',
      label: 'Projects',
      icon: FolderKanban,
      active: isProjectsActive,
      count: projectCount > 0 ? projectCount : undefined,
      onClick: () => {
        onSelectSheet('none');
        onChangeView('projects');
      },
    },
    {
      id: 'canvas',
      label: 'Canvas',
      icon: Eye,
      active: isCanvasActive,
      onClick: () => {
        onSelectSheet('none');
        onChangeView('studio');
      },
    },
    {
      id: 'compare',
      label: 'Compare',
      icon: GitCompare,
      active: isCompareActive,
      onClick: () => {
        onSelectSheet('none');
        onChangeView('compare');
      },
    },
    {
      id: 'controls',
      label: 'Controls',
      icon: SlidersHorizontal,
      active: isControlsActive,
      onClick: () => {
        if (activeView !== 'studio') onChangeView('studio');
        onSelectSheet(isControlsActive ? 'none' : 'controls');
      },
    },
    {
      id: 'insights',
      label: 'Insights',
      icon: BarChart3,
      active: isInsightsActive,
      count: aoiCount > 0 ? aoiCount : undefined,
      onClick: () => {
        if (activeView !== 'studio') onChangeView('studio');
        onSelectSheet(isInsightsActive ? 'none' : 'insights');
      },
    },
  ];

  return (
    <nav
      aria-label="Mobile navigation"
      className="lg:hidden fixed bottom-0 inset-x-0 z-30 border-t border-border bg-card/95 backdrop-blur-md pb-safe"
    >
      <div className="grid grid-cols-5 h-14">
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={item.onClick}
              className={cn(
                'relative flex flex-col items-center justify-center gap-0.5 min-h-[44px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
                item.active ? 'text-primary' : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <div className="relative">
                <Icon className="h-[19px] w-[19px]" />
                {item.count !== undefined && (
                  <span className="absolute -right-2.5 -top-1 text-[10px] font-mono font-semibold tabular-nums text-primary">
                    {item.count}
                  </span>
                )}
              </div>
              <span className="text-[10px] font-medium leading-none">{item.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
