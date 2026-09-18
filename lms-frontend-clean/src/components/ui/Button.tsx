import { forwardRef } from 'react';
import { Loader2 } from 'lucide-react';

import { cn } from '@/lib/utils';

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
}

const VARIANTS: Record<ButtonVariant, string> = {
  primary: cn(
    'bg-gradient-to-r from-cyan to-violet text-white shadow-glow',
    'hover:from-cyan/90 hover:to-violet/90 hover:shadow-glow-lg',
    'active:from-cyan/80 active:to-violet/80',
  ),
  secondary: cn(
    'bg-panel border border-border text-text',
    'hover:border-border2 hover:bg-cyan-dim hover:text-cyan',
  ),
  ghost: cn(
    'bg-transparent border border-transparent text-text2',
    'hover:bg-cyan-dimmer hover:border-border hover:text-text',
  ),
  danger: cn(
    'bg-rose/10 border border-rose/30 text-rose',
    'hover:bg-rose/15 hover:border-rose/50',
  ),
};

const SIZES: Record<ButtonSize, string> = {
  sm: 'h-8 px-3 text-xs gap-1.5 rounded-cin',
  md: 'h-10 px-4 text-sm gap-2 rounded-cin',
  lg: 'h-11 px-6 text-[15px] gap-2 rounded-cin-lg',
};

/**
 * Primary action button for the cinematic aurora system.
 * Variants: primary (cyan→violet gradient), secondary (glass), ghost, danger.
 */
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'primary', size = 'md', loading = false, disabled, className, children, ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      disabled={disabled || loading}
      className={cn(
        'inline-flex items-center justify-center font-display font-bold whitespace-nowrap',
        'transition-all duration-200 select-none',
        'disabled:opacity-50 disabled:cursor-not-allowed disabled:pointer-events-none',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan/40',
        VARIANTS[variant],
        SIZES[size],
        className,
      )}
      {...props}
    >
      {loading && <Loader2 className="animate-spin" size={size === 'sm' ? 13 : 16} />}
      {children}
    </button>
  );
});
