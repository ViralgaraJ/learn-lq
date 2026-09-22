import { Loader2 } from 'lucide-react';

import { cn } from '@/lib/utils';

export interface SwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  loading?: boolean;
  'aria-label'?: string;
}

/** Compact on/off toggle for a single boolean setting in a list row. */
export function Switch({ checked, onChange, disabled = false, loading = false, ...props }: SwitchProps) {
  const isDisabled = disabled || loading;
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={isDisabled}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors duration-200',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan/40',
        checked ? 'border-teal/40 bg-teal shadow-glow' : 'border-border bg-cyan-dimmer',
        isDisabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer',
      )}
      {...props}
    >
      {loading ? (
        <Loader2 size={12} className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 animate-spin text-white" />
      ) : (
        <span
          className={cn(
            'inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform duration-200',
            checked ? 'translate-x-[22px]' : 'translate-x-1',
          )}
        />
      )}
    </button>
  );
}
