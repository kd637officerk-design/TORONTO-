import React from 'react';
import { Bell, Clock, Settings } from 'lucide-react';
import { formatClockTime } from '../utils/clockReminders';

interface TopFeatureBarProps {
  isFeaturesOpen: boolean;
  hasActiveFeatureHighlight: boolean;
  onToggleFeaturesWindow: () => void;
  onOpenClockSection: () => void;
  now: Date;
  use24Hour: boolean;
  hasActiveClockReminder: boolean;
  panelOpacity: number;
}

export const TopFeatureBar: React.FC<TopFeatureBarProps> = ({
  isFeaturesOpen,
  hasActiveFeatureHighlight,
  onToggleFeaturesWindow,
  onOpenClockSection,
  now,
  use24Hour,
  hasActiveClockReminder,
  panelOpacity,
}) => {
  const headerBg = `rgba(10, 12, 17, ${Math.min(0.68, panelOpacity / 100)})`;

  return (
    <header
      style={{ backgroundColor: headerBg }}
      className="relative z-[45] flex items-center justify-between gap-3 px-4 md:px-5 h-11 border-b border-white/[0.07] backdrop-blur-md transition-colors duration-200"
    >
      {/* Left: Brand Name */}
      <span className="font-display text-sm font-semibold tracking-tight text-zinc-100 whitespace-nowrap shrink-0">
        Bill&apos;s Cave
      </span>

      {/* Right: Live Clock Chip + Settings Gear */}
      <div className="relative flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={onOpenClockSection}
          title="Clock & Hour Reminders"
          aria-label="Open Clock & Hour Reminders"
          className={`h-8 px-2.5 rounded-lg flex items-center gap-1.5 text-xs font-mono-tabular transition-colors border ${
            hasActiveClockReminder
              ? 'bg-amber-400/12 border-amber-400/35 text-amber-300 hover:bg-amber-400/20'
              : 'bg-white/[0.05] border-white/[0.08] text-zinc-200 hover:text-amber-300 hover:bg-white/[0.1]'
          }`}
        >
          <Clock className="w-3.5 h-3.5 shrink-0" />
          <span>{formatClockTime(now, use24Hour)}</span>
          {hasActiveClockReminder && (
            <Bell className="w-3 h-3 text-amber-400 shrink-0" />
          )}
        </button>

        <button
          type="button"
          onClick={onToggleFeaturesWindow}
          aria-label={isFeaturesOpen ? 'Close Features window' : 'Open Features window'}
          aria-expanded={isFeaturesOpen}
          title="Features & Settings"
          className={`relative w-9 h-9 flex items-center justify-center rounded-lg transition-colors ${
            isFeaturesOpen
              ? 'text-amber-400 bg-amber-400/15'
              : hasActiveFeatureHighlight
                ? 'text-amber-300 hover:text-amber-200 hover:bg-white/[0.08]'
                : 'text-zinc-200 hover:text-amber-300 hover:bg-white/[0.08]'
          }`}
        >
          <Settings className="w-4 h-4" />
        </button>
      </div>
    </header>
  );
};
