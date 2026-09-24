import { forwardRef } from 'react';
import type { LucideIcon } from 'lucide-react';

import { cn } from '@/lib/utils';

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  /** Optional leading icon. */
  icon?: LucideIcon;
  /** Render in an error (rose) state. */
  invalid?: boolean;
  /** Optional trailing element (e.g. a show/hide button). */
  trailing?: React.ReactNode;
}

/**
 * Text input with optional leading icon and focus glow.
 * Maps to the reference `.srch` field styling.
 */
export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { icon: Icon, invalid = false, trailing, className, ...props },
  ref,
) {
  return (
    <div
      className={cn(
        'group flex items-center gap-2.5 rounded-cin px-3.5',
        'bg-cyan-dimmer border transition-all duration-200',
        'focus-within:bg-cyan-dim focus-within:shadow-glow',
        invalid ? 'border-rose/50 focus-within:border-rose' : 'border-border focus-within:border-border2',
        props.disabled && 'opacity-60 focus-within:shadow-none',
      )}
    >
      {Icon && <Icon size={16} className="text-text3 flex-shrink-0" />}
      <input
        ref={ref}
        className={cn(
          'w-full bg-transparent border-none outline-none py-2.5',
          'text-sm font-medium text-text placeholder:text-text3',
          'disabled:cursor-not-allowed',
          className,
        )}
        {...props}
      />
      {trailing}
    </div>
  );
});
