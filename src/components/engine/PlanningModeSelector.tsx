import React from 'react';
import { ArrowRightCircle, ArrowLeftCircle } from 'lucide-react';
import { PlanningMode } from '../../types';

export type PlanningModeOptionLabel = 'FORWARD PLANNING' | 'BACKWARD PLANNING';

interface PlanningModeSelectorProps {
  options?: [PlanningModeOptionLabel, PlanningModeOptionLabel] | PlanningModeOptionLabel[];
  value: PlanningMode;
  onChange: (mode: PlanningMode) => void;
  compact?: boolean;
}

export const PlanningModeSelector: React.FC<PlanningModeSelectorProps> = ({
  options = ['FORWARD PLANNING', 'BACKWARD PLANNING'],
  value,
  onChange,
  compact = false
}) => {
  return (
    <div
      role="tablist"
      aria-label="Planning Mode Selector"
      className="inline-flex items-center p-1 rounded-lg bg-[var(--color-surface)] border border-[var(--color-border)] gap-1"
    >
      {options.map(label => {
        const mode: PlanningMode = label.startsWith('BACKWARD') ? 'BACKWARD' : 'FORWARD';
        const isActive = value === mode;
        return (
          <button
            key={label}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onChange(mode)}
            className={`inline-flex items-center gap-1.5 rounded-md font-bold tracking-wide transition-all cursor-pointer whitespace-nowrap ${
              compact ? 'px-2.5 py-1 text-[11px]' : 'px-3.5 py-1.5 text-xs'
            } ${
              isActive
                ? mode === 'FORWARD'
                  ? 'bg-sky-600 text-white shadow-xs'
                  : 'bg-indigo-600 text-white shadow-xs'
                : 'text-[var(--color-text-muted)] hover:text-[var(--color-text)] hover:bg-[var(--color-surface-3)]'
            }`}
          >
            {mode === 'FORWARD' ? (
              <ArrowRightCircle className={compact ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
            ) : (
              <ArrowLeftCircle className={compact ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
            )}
            <span>{label}</span>
          </button>
        );
      })}
    </div>
  );
};
