import React from 'react';
import { Eye, SlidersHorizontal, BarChart3, FolderKanban } from 'lucide-react';
import { cn } from '@/lib/utils';

export type MobileSheetTab = 'none' | 'controls' | 'insights' | 'studio';

interface MobileBottomNavProps {
  activeSheet: MobileSheetTab;
  onSelectSheet: (sheet: MobileSheetTab) => void;
  aoiCount: number;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  activeSheet,
  onSelectSheet,
  aoiCount,
}) => {
  const items: { id: MobileSheetTab; label: string; icon: typeof Eye; count?: number }[] = [
    { id: 'none', label: 'Canvas', icon: Eye },
    { id: 'controls', label: 'Controls', icon: SlidersHorizontal },
    { id: 'insights', label: 'Insights', icon: BarChart3, count: aoiCount > 0 ? aoiCount : undefined },
    { id: 'studio', label: 'Studio', icon: FolderKanban },
  ];

  return (
    <nav
      aria-label="Mobile studio navigation"
      className="lg:hidden fixed bottom-0 inset-x-0 z-30 border-t border-border bg-card/95 backdrop-blur-md pb-safe"
    >
      <div className="grid grid-cols-4 h-14">
        {items.map((item) => {
          const Icon = item.icon;
          const active = activeSheet === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectSheet(active && item.id !== 'none' ? 'none' : item.id)}
              className={cn(
                'relative flex flex-col items-center justify-center gap-0.5 min-h-[44px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
                active ? 'text-primary' : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <div className="relative">
                <Icon className="h-5 w-5" />
                {item.count !== undefined && (
                  <span className="absolute -right-2.5 -top-1 text-[10px] font-mono font-semibold tabular-nums text-primary">
                    {item.count}
                  </span>
                )}
              </div>
              <span className="text-[11px] font-medium leading-none">{item.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
